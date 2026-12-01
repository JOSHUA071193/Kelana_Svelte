import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';

/**
 * MasterList Customer - Salesman (COT Sales118, mCustomerBySalesman0..6): which customers each
 * salesman of a divisi covers — dbo.mCustomerBySalesman, the same rows the Customer page's
 * "Pindah Salesman" edits.
 */

export type Opt = { value: string; label: string };

export interface MasterListRow {
	/** MasterListID1 — the row key. */
	id: string;
	customerId: string;
	namaCustGroup: string;
	customerName: string;
	kota: string;
	areaSales: string;
	namaAreaSales: string;
	tipeHarga: string;
}

export interface AvailableCustomer {
	customerId: string;
	customerName: string;
	customerAddress: string;
	tipeHarga: string;
	areaSales: string;
}

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);

/** mCustomerBySalesman1: the member's divisions. */
export async function listDivisi(memberId: number): Promise<Opt[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT DivisiID, NamaDivisi FROM dbo.mDivisi WHERE MemberID = @memberId ORDER BY DivisiID`,
		{ memberId }
	);
	return rows.map((r) => ({ value: s(r.DivisiID), label: s(r.NamaDivisi) }));
}

/** mCustomerBySalesman2: active salesmen of one divisi. */
export async function listSalesmen(memberId: number, divisiId: string): Promise<Opt[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT SalesmanID, NamaSalesman FROM dbo.mSalesman
		 WHERE MemberID = @memberId AND DivisiID = @divisiId AND StatusAktif = 1 ORDER BY SalesmanID`,
		{ memberId, divisiId }
	);
	return rows.map((r) => ({ value: s(r.SalesmanID), label: s(r.NamaSalesman) }));
}

/** ddw_mSalesman (the "Trans Mapping Cust" dialog): every active salesman, by name. */
export async function listAllActiveSalesmen(memberId: number): Promise<Opt[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT SalesmanID, NamaSalesman FROM dbo.mSalesman WHERE MemberID = @memberId AND StatusAktif = 1 ORDER BY NamaSalesman`,
		{ memberId }
	);
	return rows.map((r) => ({ value: s(r.SalesmanID), label: s(r.NamaSalesman) }));
}

const FROM = `FROM dbo.mCustomerBySalesman b
	INNER JOIN dbo.mCustomer a ON a.MemberID = b.MemberID AND a.CustomerID = b.CustomerID
	LEFT JOIN dbo.mCustGroup c ON c.MemberID = a.MemberID AND c.CustGroup = a.CustGroup
	LEFT JOIN dbo.mAreaSales d ON d.MemberID = a.MemberID AND d.AreaSales = a.AreaSales
	WHERE b.MemberID = @memberId AND b.DivisiID = @divisiId AND b.SalesmanID = @salesmanId`;

const COLUMN_MAP: SqlColumnMap = {
	customerId: 'a.CustomerID',
	namaCustGroup: 'c.NamaCustGroup',
	customerName: 'a.CustomerName',
	kota: 'a.Kota',
	areaSales: 'a.AreaSales',
	namaAreaSales: 'd.NamaAreaSales',
	tipeHarga: 'a.TipeHarga'
};

/** mCustomerBySalesman3: the customers on one salesman's list (old order: NamaCustGroup). */
export async function listMasterList(
	memberId: number,
	divisiId: string,
	salesmanId: string,
	params: PaginationParams
): Promise<PaginatedResult<MasterListRow>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, divisiId, salesmanId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${Object.values(COLUMN_MAP).map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['c.NamaCustGroup', 'a.CustomerID'] });

	const pageSize = Math.min(500, Math.max(1, params.pageSize || 15));
	const total = Number((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n ?? 0);
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT b.MasterListID1, a.CustomerID, c.NamaCustGroup, a.CustomerName, a.Kota, a.AreaSales, d.NamaAreaSales, a.TipeHarga
		 ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map((r) => ({
			id: String(r.MasterListID1),
			customerId: s(r.CustomerID),
			namaCustGroup: s(r.NamaCustGroup),
			customerName: s(r.CustomerName),
			kota: s(r.Kota),
			areaSales: s(r.AreaSales),
			namaAreaSales: s(r.NamaAreaSales),
			tipeHarga: s(r.TipeHarga)
		})),
		total,
		page,
		pageSize,
		totalPages
	};
}

/**
 * sp_retrieve_masterlist_by_salesman: active customers not yet on any salesman's list in this
 * divisi (old order: AreaSales, CustomerID).
 */
export async function listAvailable(memberId: number, divisiId: string): Promise<AvailableCustomer[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.CustomerID, a.CustomerName, a.CustomerAddress, a.TipeHarga, a.AreaSales
		 FROM dbo.mCustomer a
		 WHERE a.MemberID = @memberId AND a.StatusAktif = 1
		   AND NOT EXISTS (SELECT 1 FROM dbo.mCustomerBySalesman b
		                   WHERE b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID AND b.DivisiID = @divisiId)
		 ORDER BY a.AreaSales, a.CustomerID`,
		{ memberId, divisiId }
	);
	return rows.map((r) => ({
		customerId: s(r.CustomerID),
		customerName: s(r.CustomerName),
		customerAddress: s(r.CustomerAddress),
		tipeHarga: s(r.TipeHarga),
		areaSales: s(r.AreaSales)
	}));
}

/**
 * "Proses MasterList": puts customers on the salesman's list. The old action took one row per
 * click; this takes the ticked ones in one transaction, skipping any already listed in the divisi
 * (so a double submit never doubles a row). Returns how many were added.
 */
export async function addToMasterList(memberId: number, divisiId: string, salesmanId: string, customerIds: string[], actor: string): Promise<number> {
	return runTx(async (tx) => {
		let added = 0;
		for (const customerId of customerIds) {
			const r = await new sql.Request(tx)
				.input('memberId', sql.Int, memberId)
				.input('divisiId', sql.VarChar(25), divisiId)
				.input('salesmanId', sql.VarChar(25), salesmanId)
				.input('customerId', sql.VarChar(25), customerId)
				.input('actor', sql.VarChar(50), actor).query(`
					INSERT INTO dbo.mCustomerBySalesman (MemberID, DivisiID, SalesmanID, CustomerID, UserCreate, DateCreate, UserEdit, DateEdit)
					SELECT @memberId, @divisiId, @salesmanId, a.CustomerID, @actor, GETDATE(), @actor, GETDATE()
					FROM dbo.mCustomer a
					WHERE a.MemberID = @memberId AND a.CustomerID = @customerId AND a.StatusAktif = 1
					  AND NOT EXISTS (SELECT 1 FROM dbo.mCustomerBySalesman b
					                  WHERE b.MemberID = @memberId AND b.CustomerID = @customerId AND b.DivisiID = @divisiId)`);
			added += r.rowsAffected[0] ?? 0;
		}
		return added;
	});
}

/** The old Delete on the MasterList grid, scoped to the member. */
export async function removeFromMasterList(memberId: number, lineId: number): Promise<boolean> {
	const r = await queryWith<{ affected: number }>(
		`DELETE FROM dbo.mCustomerBySalesman WHERE MasterListID1 = @lineId AND MemberID = @memberId; SELECT @@ROWCOUNT AS affected;`,
		{ memberId, lineId }
	);
	return (r[0]?.affected ?? 0) > 0;
}

/**
 * "Trans Mapping Cust": hands every customer of one salesman to another. The old SQL matched on
 * SalesmanID alone; here also the member, and DivisiID follows the new salesman as on every row.
 */
export async function transferCustomers(memberId: number, fromSalesman: string, toSalesman: string, actor: string): Promise<number> {
	const r = await queryWith<{ affected: number }>(
		`DECLARE @div varchar(25) = (SELECT DivisiID FROM dbo.mSalesman WHERE MemberID = @memberId AND SalesmanID = @toSalesman);
		 UPDATE dbo.mCustomerBySalesman SET SalesmanID = @toSalesman, DivisiID = ISNULL(@div, DivisiID), UserEdit = @actor, DateEdit = GETDATE()
		 WHERE MemberID = @memberId AND SalesmanID = @fromSalesman;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, fromSalesman, toSalesman, actor }
	);
	return Number(r[0]?.affected ?? 0);
}
