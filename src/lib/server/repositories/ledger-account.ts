import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';

/**
 * The AR / AP ledger accounts — `dbo.mAccount` where AccountTipe = 'AR' or 'AP':
 *
 *   AR › Daftar Customer (COT Master1: mCustomer0/1)  synced from mCustomer by sp_check_mCustomer
 *   AP › Daftar Supplier (COT Master2: mSupplier0/1)  synced from mSupplier by sp_check_mSupplier
 *
 * The old pages only list them: New, Edit and Delete are hidden (roles "xxx"); the accounts are
 * kept in step with the Sales / Purchase master by "Sinchronisasi Data".
 */

export type LedgerTipe = 'AR' | 'AP';

export interface LedgerAccount {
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

/** The master each ledger copies from, and the old procedure that does it. */
const SOURCE: Record<LedgerTipe, { table: string; key: string; sp: string }> = {
	AR: { table: 'dbo.mCustomer', key: 'CustomerID', sp: 'dbo.sp_check_mCustomer' },
	AP: { table: 'dbo.mSupplier', key: 'SupplierID', sp: 'dbo.sp_check_mSupplier' }
};

const BASE = `FROM dbo.mAccount a WHERE a.MemberID = @memberId AND a.AccountTipe = @tipe`;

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

/** mCustomer1 / mSupplier1 grid1 (old order AccountNo). */
export async function listLedgerAccounts(tipe: LedgerTipe, memberId: number, params: PaginationParams): Promise<PaginatedResult<LedgerAccount>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, tipe, ...filter.params };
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

/** Customers / suppliers of the master that have no ledger account yet (what a sync would add). */
export async function countUnsynced(tipe: LedgerTipe, memberId: number): Promise<number> {
	const src = SOURCE[tipe];
	const r = await queryWith<{ n: number }>(
		`SELECT COUNT(*) AS n FROM ${src.table} s
		 WHERE s.MemberID = @memberId
		   AND NOT EXISTS (SELECT 1 FROM dbo.mAccount a WHERE a.MemberID = @memberId AND a.AccountTipe = @tipe AND a.AccountNo = s.${src.key})`,
		{ memberId, tipe }
	);
	return Number(r[0]?.n ?? 0);
}

/**
 * "Sinchronisasi Data": the old stored procedure itself, which adds a ledger account for every
 * customer / supplier without one and copies name, address, city, phone, fax, NPWP (for AR also
 * the tax address) and status onto the existing ones — all within the member it is given.
 */
export async function syncLedger(tipe: LedgerTipe, memberId: number): Promise<{ added: number }> {
	const before = await countUnsynced(tipe, memberId);
	await queryWith(`EXEC ${SOURCE[tipe].sp} @memberId`, { memberId });
	return { added: before - (await countUnsynced(tipe, memberId)) };
}
