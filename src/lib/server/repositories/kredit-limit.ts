import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';

/**
 * Kredit Limit - Prinsipal (COT Sales117: mKreditLimit0/1/2) — `dbo.mCustomerKreditLimit`, one
 * credit limit per customer per principal; the same rows as the Customer page's "Kredit Limit" tab.
 */

export interface PrinsipalKL {
	prinsipalId: string;
	namaPrinsipal: string;
	totalKreditLimit: number;
}

export interface KreditLimitRow {
	/** KreditLimitID. */
	id: string;
	prinsipalId: string;
	customerId: string;
	customerName: string;
	kreditLimit: number;
	kontrolKreditLimit: boolean;
	totalKreditLimit: number;
}

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);

/** mKreditLimit1: the member's active principals with the sum of their customers' limits. */
export async function listPrinsipalKL(memberId: number): Promise<PrinsipalKL[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.PrinsipalID, a.NamaPrinsipal, ISNULL(b.Total, 0) AS TotalKreditLimit
		 FROM dbo.mPrinsipal a
		 LEFT JOIN (SELECT PrinsipalID, SUM(KreditLimit) AS Total FROM dbo.mCustomerKreditLimit
		            WHERE MemberID = @memberId GROUP BY PrinsipalID) b ON b.PrinsipalID = a.PrinsipalID
		 WHERE a.MemberID = @memberId AND a.StatusAktif = 1
		 ORDER BY a.PrinsipalID`,
		{ memberId }
	);
	return rows.map((r) => ({ prinsipalId: s(r.PrinsipalID), namaPrinsipal: s(r.NamaPrinsipal), totalKreditLimit: n(r.TotalKreditLimit) }));
}

/** As the old command: INNER JOIN mCustomer, so limits of customers that no longer exist stay hidden. */
const FROM = `FROM dbo.mCustomerKreditLimit a
	INNER JOIN dbo.mCustomer b ON b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID
	WHERE a.MemberID = @memberId AND a.PrinsipalID = @prinsipalId`;

const COLUMN_MAP: SqlColumnMap = {
	customerId: 'a.CustomerID',
	customerName: 'b.CustomerName',
	kreditLimit: 'a.KreditLimit',
	kontrolKreditLimit: "CASE WHEN ISNULL(b.KontrolKreditLimit, 0) = 1 THEN 'yes' ELSE 'no' END",
	totalKreditLimit: 'b.TotalKreditLimit'
};
const SEARCH = ['a.CustomerID', 'b.CustomerName'];

/** mKreditLimit2: one principal's limits per customer, with the page totals the old grid summed. */
export async function listKreditLimit(
	memberId: number,
	prinsipalId: string,
	params: PaginationParams
): Promise<PaginatedResult<KreditLimitRow> & { sumKreditLimit: number; sumTotalKreditLimit: number }> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, prinsipalId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.CustomerID', 'a.KreditLimitID'] });

	const pageSize = Math.min(500, Math.max(1, params.pageSize || 15));
	const agg = (
		await queryWith<Record<string, unknown>>(
			`SELECT COUNT(*) AS n, ISNULL(SUM(a.KreditLimit), 0) AS kl, ISNULL(SUM(b.TotalKreditLimit), 0) AS tkl ${FROM}${where}`,
			bound
		)
	)[0];
	const total = n(agg?.n);
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.KreditLimitID, a.PrinsipalID, a.CustomerID, b.CustomerName, a.KreditLimit, b.KontrolKreditLimit, b.TotalKreditLimit
		 ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map((r) => ({
			id: String(r.KreditLimitID),
			prinsipalId: s(r.PrinsipalID),
			customerId: s(r.CustomerID),
			customerName: s(r.CustomerName),
			kreditLimit: n(r.KreditLimit),
			kontrolKreditLimit: r.KontrolKreditLimit === true,
			totalKreditLimit: n(r.TotalKreditLimit)
		})),
		total,
		page,
		pageSize,
		totalPages,
		sumKreditLimit: n(agg?.kl),
		sumTotalKreditLimit: n(agg?.tkl)
	};
}

/** The old Edit: only "KL Rp." changes. Scoped to the member and principal shown. */
export async function updateKL(memberId: number, prinsipalId: string, id: number, amount: number, actor: string): Promise<boolean> {
	const r = await queryWith<{ affected: number }>(
		`UPDATE dbo.mCustomerKreditLimit SET KreditLimit = @amount, UserEdit = @actor, DateEdit = GETDATE()
		 WHERE KreditLimitID = @id AND MemberID = @memberId AND PrinsipalID = @prinsipalId;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, prinsipalId, id, amount, actor }
	);
	return (r[0]?.affected ?? 0) > 0;
}

/**
 * "Refresh Kredit Limit" — sp_generate_customer_kreditlimit: a 0 limit for every active customer
 * of the member that has none for this principal. Returns how many rows were added.
 */
export async function refreshKL(memberId: number, prinsipalId: string, actor: string): Promise<number> {
	const r = await queryWith<{ affected: number }>(
		`INSERT INTO dbo.mCustomerKreditLimit (MemberID, CustomerID, PrinsipalID, KreditLimit, UserCreate, DateCreate)
		 SELECT a.MemberID, a.CustomerID, @prinsipalId, 0.00, @actor, GETDATE()
		 FROM dbo.mCustomer a
		 WHERE a.MemberID = @memberId AND a.StatusAktif = 1
		   AND NOT EXISTS (SELECT 1 FROM dbo.mCustomerKreditLimit b WITH (UPDLOCK, HOLDLOCK)
		                   WHERE b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID AND b.PrinsipalID = @prinsipalId);
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, prinsipalId, actor }
	);
	return Number(r[0]?.affected ?? 0);
}
