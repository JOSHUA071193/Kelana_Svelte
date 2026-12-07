import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { datasetDef, type ArapDataset, type ArapParty, type ArapPilihan, type ArapRow, type ArapSide } from '$lib/types/report-arap';

/**
 * Report › AR / AP — see $lib/types/report-arap. Each dataset is the old procedure's SELECT as a
 * derived table, so the grid's search, filters, sort and paging apply on top of it. Differences
 * from the procedures: sp_rpt_*_listing1 read MemberID 1 whatever the user's member, here it is the
 * user's; and sp_rpt_*_ledger's running balance (its cursor updated RPT_AP_Ledger even for AR, so AR
 * Saldo Akhir stayed 0) is a window sum. On the AP card the invoice is a Kredit and the balance is
 * Saldo Awal + Kredit - Debet, so a payment (a debit on Hutang Dagang) lowers it; the old AP card
 * put the invoice under Debet too.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => Number(v ?? 0) || 0;
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);

const SIDE = {
	ar: { tipe: 'AR', link: 'ARID', partyParam: 'CustomerID', mutasi: 'TF_MutasiAR', debetKredit: 'TF_MutasiAR_Debet_Kredit' },
	ap: { tipe: 'AP', link: 'APID', partyParam: 'SupplierID', mutasi: 'TF_MutasiAP', debetKredit: 'TF_MutasiAP_Debet_Kredit' }
} as const;

/* ---- The saved choice ------------------------------------------------------------------------ */

const monthOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const todayIso = () => {
	const d = new Date();
	return `${monthOf(d)}-${String(d.getDate()).padStart(2, '0')}`;
};

/** The Retrieve dialogs' New rule: the saved dates / month, else today. */
export async function getArapPilihan(memberId: number, side: ArapSide, user: string): Promise<ArapPilihan> {
	const t = SIDE[side];
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT p.TglStart, p.TglEnd, p.Periode, p.${t.partyParam} AS PartyID,
		        (SELECT TOP 1 AccountName FROM dbo.mAccount WHERE MemberID = @memberId AND AccountTipe = @tipe AND AccountNo = p.${t.partyParam}) AS PartyName
		 FROM dbo.aspnet_Users_Parameters p WHERE p.UserName = @user`,
		{ user, memberId, tipe: t.tipe }
	);
	const r = rows[0];
	const today = todayIso();
	return {
		tglStart: isoDate(r?.TglStart) || today,
		tglEnd: isoDate(r?.TglEnd) || today,
		periode: isoDate(r?.Periode).slice(0, 7) || today.slice(0, 7),
		partyId: s(r?.PartyID),
		partyName: s(r?.PartyName)
	};
}

/** The Retrieve actions' UPDATE: only the fields of that dialog; Periode as the month's first day. */
export async function saveArapPilihan(
	side: ArapSide,
	user: string,
	p: { tglStart: string; tglEnd: string; partyId?: string } | { periode: string }
): Promise<void> {
	if ('periode' in p) {
		await queryWith(`UPDATE dbo.aspnet_Users_Parameters SET Periode = @periode WHERE UserName = @user`, { user, periode: `${p.periode}-01` });
		return;
	}
	const party = p.partyId === undefined ? '' : `, ${SIDE[side].partyParam} = @partyId`;
	await queryWith(`UPDATE dbo.aspnet_Users_Parameters SET TglStart = @tglStart, TglEnd = @tglEnd${party} WHERE UserName = @user`, {
		user,
		tglStart: p.tglStart,
		tglEnd: p.tglEnd,
		partyId: p.partyId ?? ''
	});
}

/** dropdown_AR_Customer / dropdown_AP_Supplier. */
export async function listArapParties(memberId: number, side: ArapSide): Promise<ArapParty[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT AccountNo, AccountName, Address, City FROM dbo.mAccount
		 WHERE MemberID = @memberId AND AccountTipe = @tipe AND StatusAktif = 1 ORDER BY AccountNo`,
		{ memberId, tipe: SIDE[side].tipe }
	);
	return rows.map((r) => ({ accountNo: s(r.AccountNo), accountName: s(r.AccountName), alamat: s(r.Address), kota: s(r.City) }));
}

export async function arapPartyExists(memberId: number, side: ArapSide, accountNo: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(
		`SELECT COUNT(*) AS n FROM dbo.mAccount WHERE MemberID = @memberId AND AccountTipe = @tipe AND AccountNo = @accountNo AND StatusAktif = 1`,
		{ memberId, tipe: SIDE[side].tipe, accountNo }
	);
	return n(rows[0]?.n) > 0;
}

/* ---- The datasets ---------------------------------------------------------------------------- */

/** mAccount AR / AP rows of the member, the procedures' party join. */
const PARTY = `(SELECT AccountID, AccountNo, AccountName FROM dbo.mAccount WHERE MemberID = @memberId AND AccountTipe = @tipe)`;

/** Each invoice's posted payments (GLJurnal2 by NoFaktur) up to the month's end. */
const paidBy = (side: ArapSide) => `(SELECT a.NoFaktur AS NoBukti, SUM(ISNULL(a.NilaiPembayaran, 0)) AS Pembayaran
	FROM dbo.GLJurnal2 a INNER JOIN dbo.GLJurnal1 b ON a.JurnalID1 = b.JurnalID1
	WHERE b.MemberID = @memberId AND ISNULL(a.${SIDE[side].link}, 0) > 0 AND b.StatusPosted = 1 AND b.Tgl < DATEADD(month, 1, @awal)
	GROUP BY a.NoFaktur)`;

/** sp_rpt_*_detail_ar / ap: invoices up to the month's end with a balance left. */
const sisa = (side: ArapSide) => `SELECT x1.ARAP AS id, x1.Tanggal AS tanggal, x1.NoBukti AS noBukti, x1.TipeDokumen AS tipeDokumen,
	x2.AccountNo AS accountNo, x2.AccountName AS accountName,
	ISNULL(x1.Tagihan, 0) - ISNULL(x3.Pembayaran, 0) AS saldo,
	DATEDIFF(day, x1.Tanggal, EOMONTH(@awal)) AS umur
	FROM dbo.ARAP x1 INNER JOIN ${PARTY} x2 ON x1.AccountNo = x2.AccountNo
	LEFT JOIN ${paidBy(side)} x3 ON x1.NoBukti = x3.NoBukti
	WHERE x1.AccountTipe = @tipe AND x1.MemberID = @memberId AND x1.Tanggal < DATEADD(month, 1, @awal)
	  AND ISNULL(x1.Tagihan, 0) - ISNULL(x3.Pembayaran, 0) <> 0`;

/** The Kartu's lines: the party's approved invoices and the posted journal lines paying them. */
const kartuLines = (side: ArapSide) => {
	const ap = side === 'ap';
	return `SELECT CAST(1 AS int) AS src, a.ARAP AS lid, a.Tanggal AS tgl, a.NoBukti AS noVoucher,
		${ap ? '0.00' : 'ISNULL(a.Tagihan, 0)'} AS debet, ${ap ? 'ISNULL(a.Tagihan, 0)' : '0.00'} AS kredit, a.Keterangan AS keterangan
	FROM dbo.ARAP a
	WHERE a.MemberID = @memberId AND a.AccountTipe = @tipe AND a.AccountNo = @party AND a.StatusApproved = 1
	  AND CONVERT(date, a.Tanggal) BETWEEN @tgl1 AND @tgl2
	UNION ALL
	SELECT 2, c.JurnalID2, a.Tgl, a.NoVoucher, ISNULL(c.Debet, 0), ISNULL(c.Kredit, 0), c.Keterangan + ' FAKTUR : ' + c.NoFaktur
	FROM dbo.GLJurnal1 a INNER JOIN dbo.GLJurnal2 c ON a.JurnalID1 = c.JurnalID1
	INNER JOIN (SELECT ARAP FROM dbo.ARAP WHERE MemberID = @memberId AND AccountTipe = @tipe AND AccountNo = @party AND StatusApproved = 1) b
	  ON c.${SIDE[side].link} = b.ARAP
	WHERE a.StatusPosted = 1 AND CONVERT(date, a.Tgl) BETWEEN @tgl1 AND @tgl2 AND a.MemberID = @memberId AND c.SupplierID = @party`;
};

function datasetSql(side: ArapSide, ds: ArapDataset): { sql: string; order: string } {
	const t = SIDE[side];
	switch (ds) {
		case 'transaksi':
			return {
				sql: `SELECT a.ARAP AS id, a.Tanggal AS tanggal, a.NoBukti AS noBukti, a.TipeDokumen AS tipeDokumen, a.AccountNo AS accountNo,
					b.AccountName AS accountName, a.DPP AS dpp, a.PPN AS ppn, a.Tagihan AS tagihan, a.Keterangan AS keterangan
					FROM dbo.ARAP a INNER JOIN ${PARTY} b ON a.AccountNo = b.AccountNo
					WHERE a.MemberID = @memberId AND a.AccountTipe = @tipe AND a.StatusApproved = 1 AND CONVERT(date, a.Tanggal) BETWEEN @tgl1 AND @tgl2`,
				order: side === 'ar' ? 'r.tanggal, r.noBukti, r.id' : 'r.tipeDokumen, r.tanggal, r.noBukti, r.id'
			};
		case 'pembayaran':
			return {
				sql: `SELECT a.JurnalID2 AS id, b.Tgl AS tgl, b.NoVoucher AS noVoucher, b.AccountID AS kasBank, d.AccountName AS melalui,
					a.NoFaktur AS noFaktur, c.AccountNo AS accountNo, c2.AccountName AS accountName,
					a.NilaiTagihan AS nilaiTagihan, a.NilaiPembayaran AS nilaiPembayaran, a.Keterangan AS keterangan
					FROM dbo.GLJurnal2 a INNER JOIN dbo.GLJurnal1 b ON a.JurnalID1 = b.JurnalID1
					INNER JOIN dbo.ARAP c ON a.${t.link} = c.ARAP AND c.AccountTipe = @tipe AND c.MemberID = @memberId
					INNER JOIN ${PARTY} c2 ON c.AccountNo = c2.AccountNo
					INNER JOIN (SELECT AccountNo, AccountName FROM dbo.mAccount WHERE MemberID = @memberId AND AccountTipe = 'GL') d ON b.AccountID = d.AccountNo
					WHERE b.MemberID = @memberId AND b.StatusPosted = 1 AND CONVERT(date, b.Tgl) BETWEEN @tgl1 AND @tgl2`,
				order: 'r.tgl, r.noVoucher, r.id'
			};
		case 'kartu': {
			// Saldo Awal: everything before the start month, plus the start month up to (not incl.) Mulai Tanggal.
			const delta = side === 'ap' ? 'k.kredit - k.debet' : 'k.debet - k.kredit';
			const awal = `(ISNULL((SELECT MutasiDebet - MutasiKredit FROM dbo.${t.debetKredit}(@memberId, '2000-01-01', @bulan1) WHERE AccountNo = @party), 0)
				+ ISNULL((SELECT MutasiDebet - MutasiKredit FROM dbo.${t.debetKredit}(@memberId, @bulan1, @tgl1) WHERE AccountNo = @party), 0))`;
			return {
				sql: `SELECT CONCAT(k.src, '-', k.lid) AS id, k.tgl, k.noVoucher, k.debet, k.kredit, k.keterangan,
					${awal} + SUM(${delta}) OVER (ORDER BY k.tgl, k.noVoucher, k.src, k.lid ROWS UNBOUNDED PRECEDING) - (${delta}) AS saldoAwal,
					${awal} + SUM(${delta}) OVER (ORDER BY k.tgl, k.noVoucher, k.src, k.lid ROWS UNBOUNDED PRECEDING) AS saldoAkhir,
					ROW_NUMBER() OVER (ORDER BY k.tgl, k.noVoucher, k.src, k.lid) AS seq
					FROM (${kartuLines(side)}) k`,
				order: 'r.seq'
			};
		}
		case 'mutasi':
			return {
				sql: `SELECT AccountID AS id, AccountNo AS accountNo, AccountName AS accountName, Alamat AS alamat, Kota AS kota,
					SaldoAwal AS saldoAwal, MutasiDebet AS mutasiDebet, MutasiKredit AS mutasiKredit, SaldoAkhir AS saldoAkhir
					FROM dbo.${t.mutasi}(@memberId, @awal)`,
				order: 'r.accountNo, r.id'
			};
		case 'detail':
			return { sql: sisa(side), order: 'r.accountNo, r.tanggal, r.noBukti, r.id' };
		case 'aging':
			// Umur = days from the invoice to the month's end: -30..0 BJT, 1-15, 16-30, 31-60, else > 60.
			return {
				sql: `SELECT z.*,
					CASE WHEN z.umur BETWEEN -30 AND 0 THEN z.saldo ELSE 0 END AS bjt,
					CASE WHEN z.umur BETWEEN 1 AND 15 THEN z.saldo ELSE 0 END AS jt15,
					CASE WHEN z.umur BETWEEN 16 AND 30 THEN z.saldo ELSE 0 END AS jt30,
					CASE WHEN z.umur BETWEEN 31 AND 60 THEN z.saldo ELSE 0 END AS jt60,
					CASE WHEN z.umur BETWEEN -30 AND 60 THEN 0 ELSE z.saldo END AS jt61
					FROM (${sisa(side)}) z`,
				order: 'r.accountNo, r.tanggal, r.noBukti, r.id'
			};
	}
}

/** The bound values every dataset may use. */
function bind(memberId: number, side: ArapSide, p: ArapPilihan): Record<string, unknown> {
	return {
		memberId,
		tipe: SIDE[side].tipe,
		tgl1: p.tglStart,
		tgl2: p.tglEnd,
		bulan1: `${p.tglStart.slice(0, 7)}-01`,
		awal: `${p.periode}-01`,
		party: p.partyId
	};
}

function mapRow(side: ArapSide, ds: ArapDataset, r: Record<string, unknown>): ArapRow {
	const out: ArapRow = { id: s(r.id) };
	for (const c of datasetDef(side, ds).columns) {
		const v = r[c.key];
		out[c.key] = c.type === 'date' ? isoDate(v) : c.type === 'number' ? n(v) : s(v);
	}
	return out;
}

export type ArapResult = PaginatedResult<ArapRow> & { totals: Record<string, number> };

/** One page of a dataset under the grid's search, filters and sort; totals over every row. */
export async function listArapReport(memberId: number, side: ArapSide, ds: ArapDataset, p: ArapPilihan, params: PaginationParams): Promise<ArapResult> {
	const def = datasetDef(side, ds);
	const { sql, order } = datasetSql(side, ds);
	const map: SqlColumnMap = Object.fromEntries(def.columns.map((c) => [c.key, `r.${c.key}`]));
	const filter = buildFilterSql(params.filters, map);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { ...bind(memberId, side, p), ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		const text = def.columns.filter((c) => !c.type || c.type === 'text').map((c) => `ISNULL(r.${c.key}, '') LIKE @search ESCAPE '\\'`);
		if (text.length) clauses.push(`(${text.join(' OR ')})`);
	}
	const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
	const sums = def.columns.filter((c) => c.sum);
	const agg = (
		await queryWith<Record<string, unknown>>(
			`SELECT COUNT(*) AS n${sums.map((c) => `, SUM(r.${c.key}) AS ${c.key}`).join('')} FROM (${sql}) r${where}`,
			bound
		)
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
		rows: rows.map((r) => mapRow(side, ds, r)),
		total,
		page,
		pageSize,
		totalPages,
		totals: Object.fromEntries(sums.map((c) => [c.key, n(agg?.[c.key])]))
	};
}

/** Every row in the report's order (grouped first, as the print's group band sorts), for Print. */
export async function listArapReportAll(memberId: number, side: ArapSide, ds: ArapDataset, p: ArapPilihan): Promise<ArapRow[]> {
	const def = datasetDef(side, ds);
	const { sql, order } = datasetSql(side, ds);
	const orderBy = def.groupBy && !order.startsWith(`r.${def.groupBy}`) ? `r.${def.groupBy}, ${order}` : order;
	const rows = await queryWith<Record<string, unknown>>(`SELECT r.* FROM (${sql}) r ORDER BY ${orderBy}`, bind(memberId, side, p));
	return rows.map((r) => mapRow(side, ds, r));
}

/** The Kartu header's Saldo Awal (Tile6): the balance before Mulai Tanggal. */
export async function getKartuSaldoAwal(memberId: number, side: ArapSide, p: ArapPilihan): Promise<number> {
	const t = SIDE[side];
	const rows = await queryWith<{ v: number }>(
		`SELECT ISNULL((SELECT MutasiDebet - MutasiKredit FROM dbo.${t.debetKredit}(@memberId, '2000-01-01', @bulan1) WHERE AccountNo = @party), 0)
		      + ISNULL((SELECT MutasiDebet - MutasiKredit FROM dbo.${t.debetKredit}(@memberId, @bulan1, @tgl1) WHERE AccountNo = @party), 0) AS v`,
		bind(memberId, side, p)
	);
	return n(rows[0]?.v);
}
