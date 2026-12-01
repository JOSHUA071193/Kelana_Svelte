import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';

/**
 * AP › Daftar Supplier (COT Master2: mSupplier0 / mSupplier1) — `dbo.mAccount` where
 * AccountTipe = 'AP', the supplier ledger accounts. The old page only lists them: New, Edit and
 * Delete are hidden (roles "xxx"); the accounts are kept in step with Purchase › Supplier by
 * "Sinchronisasi Data" (sp_check_mSupplier).
 */

export interface ApSupplier {
	/** AccountID. */
	id: string;
	accountNo: string;
	accountName: string;
	address: string;
	city: string;
	telp: string;
	fax: string;
	npwp: string;
	addressTax: string;
	cityTax: string;
	aktif: boolean;
}

const BASE = `FROM dbo.mAccount a WHERE a.MemberID = @memberId AND a.AccountTipe = 'AP'`;

const COLUMN_MAP: SqlColumnMap = {
	accountNo: 'a.AccountNo',
	accountName: 'a.AccountName',
	address: 'a.Address',
	city: 'a.City',
	telp: 'a.Telp',
	fax: 'a.Fax',
	npwp: 'a.NPWP',
	aktif: "CASE WHEN ISNULL(a.StatusAktif, 0) = 1 THEN 'yes' ELSE 'no' END"
};
const SEARCH = ['a.AccountNo', 'a.AccountName', 'a.Address', 'a.City', 'a.Telp', 'a.NPWP'];

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);

/** mSupplier1 grid1 (old order AccountNo). */
export async function listApSupplier(memberId: number, params: PaginationParams): Promise<PaginatedResult<ApSupplier>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = BASE + clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.AccountNo', 'a.AccountID'] });

	const pageSize = Math.min(500, Math.max(1, params.pageSize || 20));
	const total = Number((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${where}`, bound))[0]?.n ?? 0);
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.AccountID, a.AccountNo, a.AccountName, a.Address, a.City, a.Telp, a.Fax, a.NPWP, a.Address_Tax, a.City_Tax, a.StatusAktif
		 ${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map((r) => ({
			id: String(r.AccountID),
			accountNo: s(r.AccountNo),
			accountName: s(r.AccountName),
			address: s(r.Address),
			city: s(r.City),
			telp: s(r.Telp),
			fax: s(r.Fax),
			npwp: s(r.NPWP),
			addressTax: s(r.Address_Tax),
			cityTax: s(r.City_Tax),
			aktif: r.StatusAktif === true
		})),
		total,
		page,
		pageSize,
		totalPages
	};
}

/** Suppliers of Purchase › Supplier that have no AP account yet (what a sync would add). */
export async function countUnsynced(memberId: number): Promise<number> {
	const r = await queryWith<{ n: number }>(
		`SELECT COUNT(*) AS n FROM dbo.mSupplier s
		 WHERE s.MemberID = @memberId
		   AND NOT EXISTS (SELECT 1 FROM dbo.mAccount a WHERE a.MemberID = @memberId AND a.AccountTipe = 'AP' AND a.AccountNo = s.SupplierID)`,
		{ memberId }
	);
	return Number(r[0]?.n ?? 0);
}

/**
 * "Sinchronisasi Data": the old stored procedure itself, which adds an AP account for every
 * supplier without one and copies name, address, city, phone, fax, NPWP and status onto the
 * existing ones — all within the member it is given.
 */
export async function syncApSupplier(memberId: number): Promise<{ added: number }> {
	const before = await countUnsynced(memberId);
	await queryWith(`EXEC dbo.sp_check_mSupplier @memberId`, { memberId });
	return { added: before - (await countUnsynced(memberId)) };
}
