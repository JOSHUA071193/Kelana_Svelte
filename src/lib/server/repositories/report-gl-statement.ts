import { queryWith } from '$lib/server/db';
import { trialBalanceSql } from '$lib/server/repositories/report-gl';
import type { GlDesignDetail, GlDesignLine, GlFormula, GlLineTipe, GlStatement, GlStatementRow } from '$lib/types/report-gl';

/**
 * Rugi / Laba and Neraca (COT ReportGL4-5): the designer (GLReport_RugiLaba / GLReport_Neraca and
 * their _Detail tables, one for every member as in COT) and the statement computed from it, which
 * sp_generate_rpt_rugilaba / _neraca wrote to Report_RugiLaba / Report_Neraca. Differences from COT:
 * - The lines run in Urut order, as they print; the procedures' cursor ran in LineID order, so a line
 *   added later between two others (Biaya Perjalanan Dinas, Urut 211) reached its total after it.
 * - Rugi / Laba takes the whole month; TF_MutasiBaLance stopped before uf_eom's day, so the month's
 *   last day was left out.
 * - The figures are the user's member (the procedures read MemberID 1), in Rupiah like the trial
 *   balance (see report-gl).
 * - Neraca's "Get Periode" ran sp_generate_rpt_rugilaba, and a new Neraca line took its Urut from
 *   the Rugi / Laba lines.
 */

const TABLE: Record<GlStatement, { line: string; detail: string }> = {
	rugilaba: { line: 'dbo.GLReport_RugiLaba', detail: 'dbo.GLReport_RugiLaba_Detail' },
	neraca: { line: 'dbo.GLReport_Neraca', detail: 'dbo.GLReport_Neraca_Detail' }
};

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => Number(v ?? 0) || 0;
const r2 = (v: number) => Math.round(v * 100) / 100;
const TIPES = ['B', 'R', 'T1', 'T2', 'T3'];
const FORMULAS = ['B', '0', '+', '-'];
const tipeOf = (v: unknown): GlLineTipe => (TIPES.includes(s(v)) ? (s(v) as GlLineTipe) : 'B');
const formulaOf = (v: unknown): GlFormula => (FORMULAS.includes(s(v)) ? (s(v) as GlFormula) : 'B');

/* ---- The designer ---------------------------------------------------------------------------- */

const mapLine = (r: Record<string, unknown>): GlDesignLine => ({
	lineId: n(r.LineID),
	urut: n(r.Urut),
	statusShow: !!r.StatusShow,
	keterangan: s(r.Keterangan),
	tipe: tipeOf(r.AccountNo),
	formula1: formulaOf(r.Formula1),
	formula2: formulaOf(r.Formula2),
	formula3: formulaOf(r.Formula3),
	detailCount: n(r.DetailCount)
});

/** The DESIGNER grid, Urut asc. */
export async function listDesignLines(kind: GlStatement): Promise<GlDesignLine[]> {
	const t = TABLE[kind];
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.*, (SELECT COUNT(*) FROM ${t.detail} d WHERE d.LineID = a.LineID) AS DetailCount FROM ${t.line} a ORDER BY a.Urut, a.LineID`,
		{}
	);
	return rows.map(mapLine);
}

/** The DETAIL grid of one line, AccountNo asc, named from the member's perkiraan. */
export async function listDesignDetails(kind: GlStatement, memberId: number, lineId: number): Promise<GlDesignDetail[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT d.LineID2, d.LineID, d.AccountNo, d.StatusPengali, b.AccountName
		 FROM ${TABLE[kind].detail} d
		 LEFT JOIN dbo.mAccount b ON b.MemberID = @memberId AND b.AccountTipe = 'GL' AND b.AccountNo = d.AccountNo
		 WHERE d.LineID = @lineId ORDER BY d.AccountNo, d.LineID2`,
		{ memberId, lineId }
	);
	return rows.map((r) => ({
		id: n(r.LineID2),
		lineId: n(r.LineID),
		accountNo: s(r.AccountNo),
		accountName: s(r.AccountName),
		statusPengali: n(r.StatusPengali) < 0 ? -1 : 1
	}));
}

/** The New rule: Urut = (lines × 10) + 10, shown, Blank. */
export async function nextUrut(kind: GlStatement): Promise<number> {
	const rows = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM ${TABLE[kind].line}`, {});
	return n(rows[0]?.n) * 10 + 10;
}

export type DesignLineValues = Omit<GlDesignLine, 'lineId' | 'detailCount'>;

/** Insert (`lineId` null) or update a line; 'gone' when it no longer exists. */
export async function saveDesignLine(kind: GlStatement, lineId: number | null, v: DesignLineValues): Promise<'ok' | 'gone' | { id: number }> {
	const t = TABLE[kind];
	const params = {
		lineId: lineId ?? 0,
		urut: v.urut,
		show: v.statusShow ? 1 : 0,
		ket: v.keterangan || null,
		tipe: v.tipe,
		f1: v.formula1,
		f2: v.formula2,
		f3: v.formula3
	};
	if (lineId) {
		const rows = await queryWith<{ n: number }>(
			`UPDATE ${t.line} SET Urut = @urut, StatusShow = @show, Keterangan = @ket, AccountNo = @tipe, Formula1 = @f1, Formula2 = @f2, Formula3 = @f3
			 WHERE LineID = @lineId; SELECT @@ROWCOUNT AS n`,
			params
		);
		return n(rows[0]?.n) > 0 ? 'ok' : 'gone';
	}
	const rows = await queryWith<{ id: number }>(
		`INSERT INTO ${t.line} (Urut, StatusShow, Keterangan, AccountNo, Formula1, Formula2, Formula3)
		 OUTPUT INSERTED.LineID AS id VALUES (@urut, @show, @ket, @tipe, @f1, @f2, @f3)`,
		params
	);
	return { id: n(rows[0]?.id) };
}

/** Delete a line with its perkiraan (COT's foreign key refused a Rugi / Laba line that had any). */
export async function deleteDesignLine(kind: GlStatement, lineId: number): Promise<boolean> {
	const t = TABLE[kind];
	const rows = await queryWith<{ n: number }>(
		`SET XACT_ABORT ON; BEGIN TRAN;
		 DELETE FROM ${t.detail} WHERE LineID = @lineId;
		 DELETE FROM ${t.line} WHERE LineID = @lineId;
		 DECLARE @n int = @@ROWCOUNT;
		 COMMIT; SELECT @n AS n`,
		{ lineId }
	);
	return n(rows[0]?.n) > 0;
}

/** Add (`id` null) or change a line's perkiraan. */
export async function saveDesignDetail(
	kind: GlStatement,
	lineId: number,
	id: number | null,
	v: { accountNo: string; statusPengali: 1 | -1 }
): Promise<'ok' | 'gone' | { error: string }> {
	const t = TABLE[kind];
	const params = { lineId, id: id ?? 0, accountNo: v.accountNo, pengali: v.statusPengali };
	const check = (
		await queryWith<{ line: number; dup: number; own: number }>(
			`SELECT (SELECT COUNT(*) FROM ${t.line} WHERE LineID = @lineId) AS line,
			        (SELECT COUNT(*) FROM ${t.detail} WHERE LineID = @lineId AND AccountNo = @accountNo AND LineID2 <> @id) AS dup,
			        (SELECT COUNT(*) FROM ${t.detail} WHERE LineID2 = @id AND LineID = @lineId) AS own`,
			params
		)
	)[0];
	if (!n(check?.line) || (id && !n(check?.own))) return 'gone';
	if (n(check?.dup)) return { error: `Perkiraan ${v.accountNo} sudah ada di baris ini.` };
	if (id) {
		await queryWith(`UPDATE ${t.detail} SET AccountNo = @accountNo, StatusPengali = @pengali WHERE LineID2 = @id AND LineID = @lineId`, params);
	} else {
		await queryWith(`INSERT INTO ${t.detail} (LineID, AccountNo, StatusPengali) VALUES (@lineId, @accountNo, @pengali)`, params);
	}
	return 'ok';
}

export async function deleteDesignDetail(kind: GlStatement, lineId: number, id: number): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(`DELETE FROM ${TABLE[kind].detail} WHERE LineID2 = @id AND LineID = @lineId; SELECT @@ROWCOUNT AS n`, {
		id,
		lineId
	});
	return n(rows[0]?.n) > 0;
}

/* ---- The statement --------------------------------------------------------------------------- */

/**
 * sp_generate_rpt_rugilaba / _neraca for a month (`periode` yyyy-mm): each line's Hasil is the sum
 * of its perkiraan × Saldo Normal (Rugi / Laba the month's Debet - Kredit, Neraca the month-end
 * balance); then in Urut order an R line prints its Hasil, a T line prints (and passes on) its
 * running total, and every line adds to / subtracts from / resets T1-T3 by its formulas.
 */
export async function computeStatement(memberId: number, kind: GlStatement, periode: string): Promise<GlStatementRow[]> {
	const t = TABLE[kind];
	const value = kind === 'rugilaba' ? 'tb.MutasiDebet - tb.MutasiKredit' : 'tb.SaldoAkhir';
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.LineID, a.Urut, a.StatusShow, a.Keterangan, a.AccountNo, a.Formula1, a.Formula2, a.Formula3, ISNULL(h.Hasil, 0) AS Hasil
		 FROM ${t.line} a
		 LEFT JOIN (
			SELECT d.LineID, SUM((${value}) * d.StatusPengali) AS Hasil
			FROM ${t.detail} d INNER JOIN (${trialBalanceSql('awal')}) tb ON tb.AccountNo = d.AccountNo
			GROUP BY d.LineID
		 ) h ON h.LineID = a.LineID
		 ORDER BY a.Urut, a.LineID`,
		{ memberId, awal: `${periode}-01` }
	);
	const total = { T1: 0, T2: 0, T3: 0 };
	const apply = (key: keyof typeof total, f: GlFormula, hasil: number) => {
		if (f === '0') total[key] = 0;
		else if (f === '+') total[key] = r2(total[key] + hasil);
		else if (f === '-') total[key] = r2(total[key] - hasil);
	};
	return rows.map((r) => {
		const line = mapLine(r);
		let hasil = r2(n(r.Hasil));
		let nilai = 0;
		if (line.tipe === 'R') nilai = hasil;
		else if (line.tipe !== 'B') nilai = hasil = total[line.tipe];
		apply('T1', line.formula1, hasil);
		apply('T2', line.formula2, hasil);
		apply('T3', line.formula3, hasil);
		return { lineId: line.lineId, urut: line.urut, keterangan: line.keterangan, tipe: line.tipe, statusShow: line.statusShow, nilai, hasil };
	});
}
