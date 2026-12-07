import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { KontakPersonRow, KontakPersonSalesman } from '$lib/types/report-kontak-person';

/**
 * Customer Kontak Person — see $lib/types/report-kontak-person. The query given for it joined
 * salesman, customer and contact on the code alone; here every join stays within the member, and
 * deactivated contacts (StatusAktif = 0, deleted in Master Customer) are left out.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);

const FROM = `FROM dbo.mCustomerBySalesman a
	LEFT JOIN dbo.mSalesman b ON b.MemberID = a.MemberID AND b.SalesmanID = a.SalesmanID
	LEFT JOIN dbo.mCustomer c ON c.MemberID = a.MemberID AND c.CustomerID = a.CustomerID
	LEFT JOIN dbo.mCustomer_CP d ON d.MemberID = a.MemberID AND d.CustomerID = a.CustomerID AND ISNULL(d.StatusAktif, 1) = 1`;

const COLUMN_MAP: SqlColumnMap = {
	namaSalesman: 'b.NamaSalesman',
	customerId: 'a.CustomerID',
	customerName: 'c.CustomerName',
	kontakPerson: 'd.KontakPerson',
	jabatan: 'd.Jabatan',
	email: 'd.Email',
	phone: 'd.Phone'
};
const SEARCH = ['b.NamaSalesman', 'a.CustomerID', 'c.CustomerName', 'd.KontakPerson', 'd.Jabatan', 'd.Email', 'd.Phone'];

/** The grid (and Export): one salesman, or all of them when `salesmanId` is empty. */
export async function listKontakPerson(memberId: number, salesmanId: string, params: PaginationParams): Promise<PaginatedResult<KontakPersonRow>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = ['a.MemberID = @memberId', ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	if (salesmanId) {
		clauses.push('a.SalesmanID = @salesmanId');
		bound.salesmanId = salesmanId;
	}
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = ` WHERE ${clauses.join(' AND ')}`;
	const order = buildOrderBy({
		map: COLUMN_MAP,
		sortBy: params.sortBy,
		sortDir: params.sortDir,
		tieBreakers: ['b.NamaSalesman', 'c.CustomerName', 'a.CustomerID', 'd.LineID', 'a.MasterListID1']
	});
	const total = Number((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n ?? 0);
	const pageSize = Math.min(50_000, Math.max(1, params.pageSize || 20));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.MasterListID1, d.LineID, a.SalesmanID, b.NamaSalesman, a.CustomerID, c.CustomerName, d.KontakPerson, d.Jabatan, d.Email, d.Phone
		 ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map((r) => ({
			id: `${r.MasterListID1}-${r.LineID ?? 0}`,
			salesmanId: s(r.SalesmanID),
			namaSalesman: s(r.NamaSalesman),
			customerId: s(r.CustomerID),
			customerName: s(r.CustomerName),
			kontakPerson: s(r.KontakPerson),
			jabatan: s(r.Jabatan),
			email: s(r.Email),
			phone: s(r.Phone)
		})),
		total,
		page,
		pageSize,
		totalPages
	};
}

/** The salesman picker: the member's salesmen that have customers, with how many. */
export async function listKontakPersonSalesman(memberId: number): Promise<KontakPersonSalesman[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.SalesmanID, MAX(b.NamaSalesman) AS NamaSalesman, COUNT(DISTINCT a.CustomerID) AS n
		 FROM dbo.mCustomerBySalesman a
		 LEFT JOIN dbo.mSalesman b ON b.MemberID = a.MemberID AND b.SalesmanID = a.SalesmanID
		 WHERE a.MemberID = @memberId
		 GROUP BY a.SalesmanID
		 ORDER BY MAX(b.NamaSalesman), a.SalesmanID`,
		{ memberId }
	);
	return rows.map((r) => ({ id: s(r.SalesmanID), nama: s(r.NamaSalesman) || s(r.SalesmanID), customers: Number(r.n ?? 0) }));
}
