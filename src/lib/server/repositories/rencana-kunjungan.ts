import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { HARI, type PlanCandidate, type PlanRow, type SalesmanPlan } from '$lib/types/rencana-kunjungan';

export { isHari } from '$lib/types/rencana-kunjungan';

/**
 * Rencana Kunjungan Salesman (COT Sales119: mRencanaKunjunganSalesman0..5) — `dbo.mSalesmanKunjungan`,
 * which customers a salesman visits on which weekday (HariKunjungan 2 = Senin … 7 = Sabtu, as
 * view_harikunjungan). A salesman can only plan customers on his MasterList (mCustomerBySalesman).
 *
 * The old screens kept the chosen salesman and day in aspnet_Users_Parameters and read them back in
 * sp_retrieve_customer_rencanakunjungan(_Hasil); here they travel with each request instead.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const HARI_SQL = `CASE a.HariKunjungan ${HARI.map((h) => `WHEN ${h.value} THEN '${h.label}'`).join(' ')} END`;

/** mRencanaKunjunganSalesman1: every salesman of the member (old order SalesmanID), with day counts. */
export async function listSalesmanPlans(memberId: number): Promise<SalesmanPlan[]> {
	const [salesmen, counts] = await Promise.all([
		queryWith<Record<string, unknown>>(
			`SELECT SalesmanID, NamaSalesman FROM dbo.mSalesman WHERE MemberID = @memberId ORDER BY SalesmanID`,
			{ memberId }
		),
		queryWith<Record<string, unknown>>(
			`SELECT a.SalesmanID, a.HariKunjungan, COUNT(*) AS n FROM dbo.mSalesmanKunjungan a
			 INNER JOIN dbo.mCustomer b ON b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID
			 WHERE a.MemberID = @memberId GROUP BY a.SalesmanID, a.HariKunjungan`,
			{ memberId }
		)
	]);
	return salesmen.map((r) => {
		const id = s(r.SalesmanID);
		const perHari: Record<number, number> = {};
		for (const c of counts) if (s(c.SalesmanID) === id) perHari[Number(c.HariKunjungan)] = Number(c.n);
		return { salesmanId: id, namaSalesman: s(r.NamaSalesman), perHari };
	});
}

const FROM = `FROM dbo.mSalesmanKunjungan a
	INNER JOIN dbo.mCustomer b ON b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID
	WHERE a.MemberID = @memberId AND a.SalesmanID = @salesmanId AND a.HariKunjungan BETWEEN 2 AND 7`;

const COLUMN_MAP: SqlColumnMap = {
	namaHari: HARI_SQL,
	customerId: 'a.CustomerID',
	customerName: 'b.CustomerName',
	kota: 'b.Kota',
	areaSales: 'b.AreaSales'
};

/**
 * mRencanaKunjunganSalesman2 (all days) / 5 (one day): the salesman's plan, old order
 * HariKunjungan, CustomerID. `hari` narrows it to one weekday.
 */
export async function listPlan(memberId: number, salesmanId: string, hari: number | null, params: PaginationParams): Promise<PaginatedResult<PlanRow>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, salesmanId, ...filter.params };
	if (hari) {
		clauses.push('a.HariKunjungan = @hari');
		bound.hari = hari;
	}
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${Object.values(COLUMN_MAP).map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({
		map: { ...COLUMN_MAP, namaHari: 'a.HariKunjungan' },
		sortBy: params.sortBy,
		sortDir: params.sortDir,
		tieBreakers: ['a.HariKunjungan', 'a.CustomerID', 'a.KunjunganID']
	});

	const pageSize = Math.min(500, Math.max(1, params.pageSize || 15));
	const total = Number((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n ?? 0);
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.KunjunganID, a.HariKunjungan, ${HARI_SQL} AS NamaHari, a.CustomerID, b.CustomerName, b.Kota, b.AreaSales
		 ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map((r) => ({
			id: String(r.KunjunganID),
			hari: Number(r.HariKunjungan),
			namaHari: s(r.NamaHari),
			customerId: s(r.CustomerID),
			customerName: s(r.CustomerName),
			kota: s(r.Kota),
			areaSales: s(r.AreaSales)
		})),
		total,
		page,
		pageSize,
		totalPages
	};
}

/**
 * sp_retrieve_customer_rencanakunjungan: the salesman's MasterList customers not yet planned on
 * that day (old order AreaSales, CustomerID).
 */
export async function listCandidates(memberId: number, salesmanId: string, hari: number): Promise<PlanCandidate[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT DISTINCT a.CustomerID, c.CustomerName, c.Kota, c.AreaSales
		 FROM dbo.mCustomerBySalesman a
		 INNER JOIN dbo.mCustomer c ON c.MemberID = a.MemberID AND c.CustomerID = a.CustomerID
		 WHERE a.MemberID = @memberId AND a.SalesmanID = @salesmanId
		   AND NOT EXISTS (SELECT 1 FROM dbo.mSalesmanKunjungan k
		                   WHERE k.MemberID = a.MemberID AND k.SalesmanID = @salesmanId
		                     AND k.HariKunjungan = @hari AND k.CustomerID = a.CustomerID)
		 ORDER BY c.AreaSales, a.CustomerID`,
		{ memberId, salesmanId, hari }
	);
	return rows.map((r) => ({ customerId: s(r.CustomerID), customerName: s(r.CustomerName), kota: s(r.Kota), areaSales: s(r.AreaSales) }));
}

/**
 * "Proses Rencana" for the ticked customers in one transaction. Only customers on the salesman's
 * MasterList are taken, and one already planned that day is skipped. Returns how many were added.
 */
export async function addPlan(memberId: number, salesmanId: string, hari: number, customerIds: string[]): Promise<number> {
	return runTx(async (tx) => {
		let added = 0;
		for (const customerId of customerIds) {
			const r = await new sql.Request(tx)
				.input('memberId', sql.Int, memberId)
				.input('salesmanId', sql.VarChar(25), salesmanId)
				.input('hari', sql.Int, hari)
				.input('customerId', sql.VarChar(25), customerId).query(`
					INSERT INTO dbo.mSalesmanKunjungan (MemberID, HariKunjungan, SalesmanID, CustomerID)
					SELECT @memberId, @hari, @salesmanId, @customerId
					WHERE EXISTS (SELECT 1 FROM dbo.mCustomerBySalesman a
					              WHERE a.MemberID = @memberId AND a.SalesmanID = @salesmanId AND a.CustomerID = @customerId)
					  AND NOT EXISTS (SELECT 1 FROM dbo.mSalesmanKunjungan k WITH (UPDLOCK, HOLDLOCK)
					                  WHERE k.MemberID = @memberId AND k.SalesmanID = @salesmanId
					                    AND k.HariKunjungan = @hari AND k.CustomerID = @customerId)`);
			added += r.rowsAffected[0] ?? 0;
		}
		return added;
	});
}

/** The old Delete on Rencana Kunjungan Harian, scoped to the member. */
export async function removePlan(memberId: number, id: number): Promise<boolean> {
	const r = await queryWith<{ affected: number }>(
		`DELETE FROM dbo.mSalesmanKunjungan WHERE KunjunganID = @id AND MemberID = @memberId; SELECT @@ROWCOUNT AS affected;`,
		{ memberId, id }
	);
	return (r[0]?.affected ?? 0) > 0;
}
