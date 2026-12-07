import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { GL_REPORT, type GlPilihan, type GlReport, type GlReportRow } from '$lib/types/report-gl';

/**
 * Report › GL — see $lib/types/report-gl. Each report is the old procedure's SELECT as a derived
 * table, so the grid's search, filters, sort and paging apply on top of it. Differences from COT:
 * - Amounts are in Rupiah: a row in RP keeps Debet / Kredit (as COT read them), a foreign-currency
 *   row (a USD bank) takes DebetRp / KreditRp. COT summed the USD amount with the Rupiah lines, so a
 *   foreign-currency journal never balanced in the ledger or the trial balance.
 * - Buku Besar's header Saldo Awal is the balance before Mulai Tanggal; sp_rpt_gl_ledger printed its
 *   variable after the running-balance cursor had overwritten it (the last row's Saldo Awal).
 * - The running balance is a window sum instead of the cursor over RPT_GL_Ledger.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => Number(v ?? 0) || 0;
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);

/* ---- The posted G/L --------------------------------------------------------------------------- */

/** A journal amount in Rupiah: RP rows as entered, foreign-currency rows their Rp column. */
const rp = (t: string, f: 'Debet' | 'Kredit') => `CASE WHEN ISNULL(${t}.CurrID, 'RP') = 'RP' THEN ISNULL(${t}.${f}, 0) ELSE ISNULL(${t}.${f}Rp, 0) END`;

/**
 * Every posted amount of the member: each header's own line (its Kas / Bank account, LineID 1) and
 * its lines (GLJurnal2), as the procedures' UNION ALL.
 */
export const POSTED_GL = `SELECT 1 AS Src, a.JurnalID1 AS Lid, a.Tgl, a.NoVoucher, 1 AS LineID, a.AccountID,
		${rp('a', 'Debet')} AS Debet, ${rp('a', 'Kredit')} AS Kredit, a.Keterangan
	FROM dbo.GLJurnal1 a WHERE a.MemberID = @memberId AND a.StatusPosted = 1 AND a.AccountID IS NOT NULL
	UNION ALL
	SELECT 2, c.JurnalID2, a.Tgl, a.NoVoucher, c.LineID, c.AccountID, ${rp('c', 'Debet')}, ${rp('c', 'Kredit')}, c.Keterangan
	FROM dbo.GLJurnal1 a INNER JOIN dbo.GLJurnal2 c ON a.JurnalID1 = c.JurnalID1
	WHERE a.MemberID = @memberId AND a.StatusPosted = 1`;

/** The member's active G/L perkiraan, the procedures' inner join. */
const ACTIVE_GL = `(SELECT AccountNo, AccountName FROM dbo.mAccount WHERE MemberID = @memberId AND AccountTipe = 'GL' AND StatusAktif = 1)`;

/**
 * TF_TrialBalance(@memberId, @periode) for the detail perkiraan: the year's opening (GLBalance) plus
 * the year's postings before the month, the month's postings, and the month-end balance. `periode`
 * names a bound date param holding the month's first day.
 */
export const trialBalanceSql = (periode: string) => `SELECT g.AccountNo,
		ISNULL(b.Saldo, 0) + ISNULL(m.AwalDebet, 0) - ISNULL(m.AwalKredit, 0) AS SaldoAwal,
		ISNULL(m.MutDebet, 0) AS MutasiDebet, ISNULL(m.MutKredit, 0) AS MutasiKredit,
		ISNULL(b.Saldo, 0) + ISNULL(m.AwalDebet, 0) - ISNULL(m.AwalKredit, 0) + ISNULL(m.MutDebet, 0) - ISNULL(m.MutKredit, 0) AS SaldoAkhir
	FROM dbo.mAccount g
	LEFT JOIN (
		SELECT AccountNo, SUM(CASE WHEN ISNULL(CurrID, 'RP') = 'RP' THEN ISNULL(SaldoAwal, 0) ELSE ISNULL(SaldoAwalRp, 0) END) AS Saldo
		FROM dbo.GLBalance WHERE MemberID = @memberId AND YEAR(Periode) = YEAR(@${periode}) GROUP BY AccountNo
	) b ON g.AccountNo = b.AccountNo
	LEFT JOIN (
		SELECT p.AccountID,
			SUM(CASE WHEN p.Tgl < @${periode} THEN p.Debet ELSE 0 END) AS AwalDebet,
			SUM(CASE WHEN p.Tgl < @${periode} THEN p.Kredit ELSE 0 END) AS AwalKredit,
			SUM(CASE WHEN p.Tgl >= @${periode} THEN p.Debet ELSE 0 END) AS MutDebet,
			SUM(CASE WHEN p.Tgl >= @${periode} THEN p.Kredit ELSE 0 END) AS MutKredit
		FROM (SELECT CONVERT(date, Tgl) AS Tgl, AccountID, Debet, Kredit FROM (${POSTED_GL}) q) p
		WHERE p.Tgl >= DATEFROMPARTS(YEAR(@${periode}), 1, 1) AND p.Tgl < DATEADD(month, 1, @${periode})
		GROUP BY p.AccountID
	) m ON g.AccountNo = m.AccountID
	WHERE g.MemberID = @memberId AND g.AccountTipe = 'GL' AND g.TipePosted = 1 AND g.StatusAktif = 1`;

/* ---- The saved choice ------------------------------------------------------------------------ */

const monthOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const todayIso = () => {
	const d = new Date();
	return `${monthOf(d)}-${String(d.getDate()).padStart(2, '0')}`;
};

/** The Retrieve dialogs' New rule: the saved dates / month / perkiraan, else today. */
export async function getGlPilihan(memberId: number, user: string): Promise<GlPilihan> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT p.TglStart, p.TglEnd, p.Periode, p.AccountNo,
		        (SELECT TOP 1 AccountName FROM dbo.mAccount WHERE MemberID = @memberId AND AccountTipe = 'GL' AND AccountNo = p.AccountNo) AS AccountName
		 FROM dbo.aspnet_Users_Parameters p WHERE p.UserName = @user`,
		{ user, memberId }
	);
	const r = rows[0];
	const today = todayIso();
	const accountName = s(r?.AccountName);
	return {
		tglStart: isoDate(r?.TglStart) || today,
		tglEnd: isoDate(r?.TglEnd) || today,
		periode: isoDate(r?.Periode).slice(0, 7) || today.slice(0, 7),
		// A perkiraan of another member (or a customer / supplier code) is no choice here.
		accountNo: accountName ? s(r?.AccountNo) : '',
		accountName
	};
}

/** The Retrieve actions' UPDATE: only the fields of that dialog; Periode as the month's first day. */
export async function saveGlPilihan(user: string, p: { tglStart: string; tglEnd: string; accountNo?: string } | { periode: string }): Promise<void> {
	if ('periode' in p) {
		await queryWith(`UPDATE dbo.aspnet_Users_Parameters SET Periode = @periode WHERE UserName = @user`, { user, periode: `${p.periode}-01` });
		return;
	}
	const account = p.accountNo === undefined ? '' : `, AccountNo = @accountNo`;
	await queryWith(`UPDATE dbo.aspnet_Users_Parameters SET TglStart = @tglStart, TglEnd = @tglEnd${account} WHERE UserName = @user`, {
		user,
		tglStart: p.tglStart,
		tglEnd: p.tglEnd,
		accountNo: p.accountNo ?? ''
	});
}

/** dropdown_GL_Perkiraan: the member's active detail perkiraan. */
export async function listGlPerkiraan(memberId: number): Promise<{ accountNo: string; accountName: string; tipeAccount: string; currId: string }[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT AccountNo, AccountName, TipeAccount, CurrID FROM dbo.mAccount
		 WHERE MemberID = @memberId AND AccountTipe = 'GL' AND TipePosted = 1 AND StatusAktif = 1 ORDER BY AccountNo`,
		{ memberId }
	);
	return rows.map((r) => ({ accountNo: s(r.AccountNo), accountName: s(r.AccountName), tipeAccount: s(r.TipeAccount), currId: s(r.CurrID) || 'RP' }));
}

export async function glPerkiraanExists(memberId: number, accountNo: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(
		`SELECT COUNT(*) AS n FROM dbo.mAccount WHERE MemberID = @memberId AND AccountTipe = 'GL' AND TipePosted = 1 AND StatusAktif = 1 AND AccountNo = @accountNo`,
		{ memberId, accountNo }
	);
	return n(rows[0]?.n) > 0;
}

/* ---- The reports ----------------------------------------------------------------------------- */

/** Buku Besar's Saldo Awal: the month's opening (TF_TrialBalance) plus the month before Mulai Tanggal. */
const LEDGER_AWAL = `ISNULL((SELECT t.SaldoAwal FROM (${trialBalanceSql('bulan1')}) t WHERE t.AccountNo = @account), 0)
	+ ISNULL((SELECT SUM(p.Debet - p.Kredit) FROM (${POSTED_GL}) p
		WHERE p.AccountID = @account AND CONVERT(date, p.Tgl) >= @bulan1 AND CONVERT(date, p.Tgl) < @tgl1), 0)`;

function reportSql(report: GlReport): { sql: string; order: string } {
	switch (report) {
		case 'listing':
			return {
				sql: `SELECT CONCAT(x.Src, '-', x.Lid) AS id, x.Tgl AS tgl, x.NoVoucher AS noVoucher, x.LineID AS lineId, x.AccountID AS accountId,
					b.AccountName AS accountName, x.Debet AS debet, x.Kredit AS kredit, x.Keterangan AS keterangan, x.Src AS src, x.Lid AS lid
					FROM (${POSTED_GL}) x INNER JOIN ${ACTIVE_GL} b ON x.AccountID = b.AccountNo
					WHERE CONVERT(date, x.Tgl) BETWEEN @tgl1 AND @tgl2`,
				order: 'r.tgl, r.noVoucher, r.lineId, r.src, r.lid'
			};
		case 'ledger': {
			const run = `SUM(x.Debet - x.Kredit) OVER (ORDER BY x.Tgl, x.NoVoucher, x.LineID, x.Src, x.Lid ROWS UNBOUNDED PRECEDING)`;
			return {
				sql: `SELECT CONCAT(x.Src, '-', x.Lid) AS id, x.Tgl AS tgl, x.NoVoucher AS noVoucher, x.Debet AS debet, x.Kredit AS kredit, x.Keterangan AS keterangan,
					@saldoAwal + ${run} - (x.Debet - x.Kredit) AS saldoAwal, @saldoAwal + ${run} AS saldoAkhir,
					ROW_NUMBER() OVER (ORDER BY x.Tgl, x.NoVoucher, x.LineID, x.Src, x.Lid) AS seq
					FROM (${POSTED_GL}) x INNER JOIN ${ACTIVE_GL} b ON x.AccountID = b.AccountNo
					WHERE x.AccountID = @account AND CONVERT(date, x.Tgl) BETWEEN @tgl1 AND @tgl2`,
				order: 'r.seq'
			};
		}
		case 'trial':
			// ReportGL3: every active G/L perkiraan, the headers (TipePosted 0) with zeros.
			return {
				sql: `SELECT CAST(a.AccountID AS varchar(20)) AS id, a.AccountNo AS accountNo, a.AccountName AS accountName, a.TipeAccount AS tipeAccount,
					CASE WHEN a.TipePosted = 1 THEN 0 ELSE 1 END AS header,
					ISNULL(t.SaldoAwal, 0) AS saldoAwal, ISNULL(t.MutasiDebet, 0) AS mutasiDebet,
					ISNULL(t.MutasiKredit, 0) AS mutasiKredit, ISNULL(t.SaldoAkhir, 0) AS saldoAkhir
					FROM dbo.mAccount a LEFT JOIN (${trialBalanceSql('awal')}) t ON a.AccountNo = t.AccountNo
					WHERE a.MemberID = @memberId AND a.AccountTipe = 'GL' AND a.StatusAktif = 1`,
				order: 'r.accountNo, r.id'
			};
	}
}

/** The bound values every report may use. */
async function bind(memberId: number, report: GlReport, p: GlPilihan): Promise<Record<string, unknown>> {
	const out: Record<string, unknown> = {
		memberId,
		tgl1: p.tglStart,
		tgl2: p.tglEnd,
		bulan1: `${p.tglStart.slice(0, 7)}-01`,
		awal: `${p.periode}-01`,
		account: p.accountNo
	};
	if (report === 'ledger') out.saldoAwal = await getLedgerSaldoAwal(memberId, p);
	return out;
}

function mapRow(report: GlReport, r: Record<string, unknown>): GlReportRow {
	const out: GlReportRow = { id: s(r.id) };
	for (const c of GL_REPORT[report].columns) {
		const v = r[c.key];
		out[c.key] = c.type === 'date' ? isoDate(v) : c.type === 'number' ? n(v) : s(v);
	}
	if (report === 'trial') out.header = n(r.header);
	return out;
}

export type GlReportResult = PaginatedResult<GlReportRow> & { totals: Record<string, number> };

/** One page of a report under the grid's search, filters and sort; totals over every row. */
export async function listGlReport(memberId: number, report: GlReport, p: GlPilihan, params: PaginationParams): Promise<GlReportResult> {
	const def = GL_REPORT[report];
	const { sql, order } = reportSql(report);
	const map: SqlColumnMap = Object.fromEntries(def.columns.map((c) => [c.key, `r.${c.key}`]));
	const filter = buildFilterSql(params.filters, map);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { ...(await bind(memberId, report, p)), ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		const text = def.columns.filter((c) => !c.type || c.type === 'text').map((c) => `ISNULL(r.${c.key}, '') LIKE @search ESCAPE '\\'`);
		if (text.length) clauses.push(`(${text.join(' OR ')})`);
	}
	const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
	const sums = def.columns.filter((c) => c.sum);
	const agg = (
		await queryWith<Record<string, unknown>>(`SELECT COUNT(*) AS n${sums.map((c) => `, SUM(r.${c.key}) AS ${c.key}`).join('')} FROM (${sql}) r${where}`, bound)
	)[0];
	const total = n(agg?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 20));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const orderBy = params.sortBy && map[params.sortBy] ? buildOrderBy({ map, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: [order] }) : order;
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT r.* FROM (${sql}) r${where} ORDER BY ${orderBy} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map((r) => mapRow(report, r)),
		total,
		page,
		pageSize,
		totalPages,
		totals: Object.fromEntries(sums.map((c) => [c.key, n(agg?.[c.key])]))
	};
}

/** Every row in the report's order, for Print. */
export async function listGlReportAll(memberId: number, report: GlReport, p: GlPilihan): Promise<GlReportRow[]> {
	const { sql, order } = reportSql(report);
	const rows = await queryWith<Record<string, unknown>>(`SELECT r.* FROM (${sql}) r ORDER BY ${order}`, await bind(memberId, report, p));
	return rows.map((r) => mapRow(report, r));
}

/** Buku Besar's header Saldo Awal (Tile6): the perkiraan's balance before Mulai Tanggal. */
export async function getLedgerSaldoAwal(memberId: number, p: GlPilihan): Promise<number> {
	const rows = await queryWith<{ v: number }>(`SELECT ${LEDGER_AWAL} AS v`, {
		memberId,
		account: p.accountNo,
		bulan1: `${p.tglStart.slice(0, 7)}-01`,
		tgl1: p.tglStart
	});
	return n(rows[0]?.v);
}
