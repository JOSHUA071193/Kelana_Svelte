import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';

/**
 * Saldo Awal GL (COT SaldoAwal_GL0/1) — `dbo.GLBalance`: the opening balance of each GL posting
 * account for January of a year (Periode = yyyy-01-01). The table has no primary key; a row is
 * MemberID + Periode + AccountNo.
 *
 * The old page kept the chosen year in aspnet_Users_Parameters.Tahun and read it back in
 * sp_generate_saldoawal_gl; here the year travels with the request.
 */

export const TAHUN_MIN = 2021;
export const TAHUN_MAX = 2050;
export const isTahun = (v: number) => Number.isInteger(v) && v >= TAHUN_MIN && v <= TAHUN_MAX;

export interface SaldoAwalRow {
	/** AccountNo — with the year, the row key. */
	id: string;
	accountName: string;
	currId: string;
	rateRp: number;
	saldoAwal: number;
	saldoAwalRp: number;
}

export interface SaldoAwalResult extends PaginatedResult<SaldoAwalRow> {
	sumSaldoAwal: number;
	sumSaldoAwalRp: number;
}

const periode = (tahun: number) => `${tahun}-01-01`;

const FROM = `FROM dbo.GLBalance a
	INNER JOIN dbo.mAccount b ON b.MemberID = a.MemberID AND b.AccountNo = a.AccountNo AND b.AccountTipe = 'GL'
	WHERE a.MemberID = @memberId AND a.Periode = @periode`;

const COLUMN_MAP: SqlColumnMap = {
	id: 'a.AccountNo',
	accountName: 'b.AccountName',
	currId: 'a.CurrID',
	rateRp: 'a.RateRp',
	saldoAwal: 'a.SaldoAwal',
	saldoAwalRp: 'a.SaldoAwalRp'
};
const SEARCH = ['a.AccountNo', 'b.AccountName', 'a.CurrID'];

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);

/** Years that already have opening balances, newest first. */
export async function listTahun(memberId: number): Promise<number[]> {
	const rows = await queryWith<{ y: number }>(
		`SELECT DISTINCT YEAR(Periode) AS y FROM dbo.GLBalance WHERE MemberID = @memberId ORDER BY y DESC`,
		{ memberId }
	);
	return rows.map((r) => Number(r.y));
}

/** SaldoAwal_GL1 grid1 (old order AccountNo), with the Sum the old grid showed — over all rows. */
export async function listSaldoAwal(memberId: number, tahun: number, params: PaginationParams): Promise<SaldoAwalResult> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, periode: periode(tahun), ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.AccountNo'] });

	const pageSize = Math.min(500, Math.max(1, params.pageSize || 15));
	const agg = (
		await queryWith<Record<string, unknown>>(
			`SELECT COUNT(*) AS n, ISNULL(SUM(a.SaldoAwal), 0) AS sa, ISNULL(SUM(a.SaldoAwalRp), 0) AS sarp ${FROM}${where}`,
			bound
		)
	)[0];
	const total = n(agg?.n);
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.AccountNo, b.AccountName, a.CurrID, a.RateRp, a.SaldoAwal, a.SaldoAwalRp
		 ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map((r) => ({
			id: s(r.AccountNo),
			accountName: s(r.AccountName),
			currId: s(r.CurrID),
			rateRp: n(r.RateRp),
			saldoAwal: n(r.SaldoAwal),
			saldoAwalRp: n(r.SaldoAwalRp)
		})),
		total,
		page,
		pageSize,
		totalPages,
		sumSaldoAwal: n(agg?.sa),
		sumSaldoAwalRp: n(agg?.sarp)
	};
}

/**
 * "Retrieve" — sp_generate_saldoawal_gl: a 0 opening balance (rate 1) for every active GL posting
 * account of the member that has none for January of the year. Returns how many rows were added.
 */
export async function retrieveSaldoAwal(memberId: number, tahun: number, actor: string): Promise<number> {
	const r = await queryWith<{ affected: number }>(
		`INSERT INTO dbo.GLBalance (MemberID, Periode, AccountNo, SaldoAwal, CreatedUser, CreatedDate, CurrID, RateRp, SaldoAwalRp)
		 SELECT @memberId, @periode, x.AccountNo, 0, @actor, GETDATE(), x.CurrID, 1, 0
		 FROM dbo.mAccount x
		 WHERE x.MemberID = @memberId AND x.AccountTipe = 'GL' AND x.TipePosted = 1 AND x.StatusAktif = 1
		   AND NOT EXISTS (SELECT 1 FROM dbo.GLBalance g WITH (UPDLOCK, HOLDLOCK)
		                   WHERE g.MemberID = @memberId AND g.Periode = @periode AND g.AccountNo = x.AccountNo);
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, periode: periode(tahun), actor }
	);
	return Number(r[0]?.affected ?? 0);
}

/** The stored currency of a row, which decides whether the rate may be edited. */
export async function getSaldoAwalCurr(memberId: number, tahun: number, accountNo: string): Promise<string | undefined> {
	const rows = await queryWith<{ CurrID: string | null }>(
		`SELECT TOP 1 CurrID FROM dbo.GLBalance WHERE MemberID = @memberId AND Periode = @periode AND AccountNo = @accountNo`,
		{ memberId, periode: periode(tahun), accountNo }
	);
	return rows[0] ? s(rows[0].CurrID) : undefined;
}

/** The old Edit: Saldo Awal, Rate RP and the Saldo Awal Rp they give. */
export async function updateSaldoAwal(
	memberId: number,
	tahun: number,
	accountNo: string,
	v: { saldoAwal: number; rateRp: number; saldoAwalRp: number },
	actor: string
): Promise<boolean> {
	const r = await queryWith<{ affected: number }>(
		`UPDATE dbo.GLBalance SET SaldoAwal = @saldoAwal, RateRp = @rateRp, SaldoAwalRp = @saldoAwalRp, CreatedUser = @actor, CreatedDate = GETDATE()
		 WHERE MemberID = @memberId AND Periode = @periode AND AccountNo = @accountNo;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, periode: periode(tahun), accountNo, actor, ...v }
	);
	return (r[0]?.affected ?? 0) > 0;
}
