import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { ClosingPo, ClosingPoLine } from '$lib/types/closing-po';

/** Closing Purchase Order — see $lib/types/closing-po. Every statement is scoped to the member. */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');

/** Qty of a P.O line received on any LBM. */
const RECEIVED = (pl: string) =>
	`ISNULL((SELECT SUM(ISNULL(b1.Qty, 0)) FROM dbo.tStok2 b1 INNER JOIN dbo.tStok1 b2 ON b2.StokID1 = b1.StokID1
	         WHERE b1.Link_PurchaseOrderID2 = ${pl}.PurchaseOrderID2), 0)`;

/** Still-open quantity of the P.O over its lines of a known product (the old "PO yang masih ada sisa"). */
const SISA = (po: string) =>
	`ISNULL((SELECT SUM(z.Sisa) FROM (SELECT ISNULL(pl.Qty, 0) - ${RECEIVED('pl')} AS Sisa FROM dbo.tPurchaseOrder2 pl
	          INNER JOIN dbo.mProduk p ON p.MemberID = ${po}.MemberID AND p.ProdukID = pl.StokID
	          WHERE pl.PurchaseOrderID1 = ${po}.PurchaseOrderID1) z WHERE z.Sisa > 0), 0)`;

/** The old grid: processed, not finished, the user's own. */
const SCOPE = `a.StatusProses = 1 AND ISNULL(a.StatusSelesai, 0) = 0 AND a.UserCreate = @user`;

const FROM = `FROM dbo.tPurchaseOrder1 a
	INNER JOIN dbo.mSupplier b ON b.MemberID = a.MemberID AND b.SupplierID = a.SupplierID
	LEFT JOIN dbo.mPrinsipal c ON c.MemberID = a.MemberID AND c.PrinsipalID = a.PrinsipalID
	OUTER APPLY (SELECT SUM(ISNULL(x.Qty, 0)) AS TotalQty, SUM(ISNULL(x.Kotor, 0)) AS TotalKotor, SUM(ISNULL(x.Pot, 0)) AS TotalPotongan,
	                    SUM(ISNULL(x.Netto, 0)) AS TotalNetto
	             FROM dbo.tPurchaseOrder2 x WHERE x.PurchaseOrderID1 = a.PurchaseOrderID1) e
	CROSS APPLY (SELECT ${SISA('a')} AS TotalSisa) f
	WHERE a.MemberID = @memberId AND ${SCOPE} AND f.TotalSisa > 0`;

const COLUMN_MAP: SqlColumnMap = {
	tgl: 'a.Tgl',
	orderId: 'a.OrderID',
	orderReff: 'a.OrderReff',
	supplierId: 'a.SupplierID',
	namaSupplier: 'b.NamaSupplier',
	namaPrinsipal: 'c.NamaPrinsipal',
	currId: 'a.CurrID',
	keterangan: 'a.Keterangan',
	totalKotor: 'e.TotalKotor',
	totalPotongan: 'e.TotalPotongan',
	totalNetto: 'e.TotalNetto',
	totalSisa: 'f.TotalSisa'
};
const SEARCH = ['a.OrderID', 'a.OrderReff', 'a.SupplierID', 'b.NamaSupplier', 'c.NamaPrinsipal', 'a.Keterangan'];

const SELECT = `a.PurchaseOrderID1, a.OrderID, a.Tgl, a.OrderReff, a.SupplierID, b.NamaSupplier, c.NamaPrinsipal, a.CurrID, a.Keterangan,
	e.TotalQty, e.TotalKotor, e.TotalPotongan, e.TotalNetto, f.TotalSisa`;

const mapPo = (r: Record<string, unknown>): ClosingPo => ({
	id: String(r.PurchaseOrderID1),
	orderId: s(r.OrderID),
	tgl: isoDate(r.Tgl),
	orderReff: s(r.OrderReff),
	supplierId: s(r.SupplierID),
	namaSupplier: s(r.NamaSupplier),
	namaPrinsipal: s(r.NamaPrinsipal),
	currId: s(r.CurrID),
	keterangan: s(r.Keterangan),
	totalQty: n(r.TotalQty),
	totalKotor: n(r.TotalKotor),
	totalPotongan: n(r.TotalPotongan),
	totalNetto: n(r.TotalNetto),
	totalSisa: n(r.TotalSisa)
});

/** tPurchaseOrder_Closing1 grid1 (old order PurchaseOrderID1 desc). */
export async function listClosingPo(memberId: number, user: string, params: PaginationParams): Promise<PaginatedResult<ClosingPo>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, user, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.PurchaseOrderID1 DESC'] });
	const pageSize = Math.min(500, Math.max(1, params.pageSize || 10));
	const total = n((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n);
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapPo), total, page, pageSize, totalPages };
}

export async function getClosingPo(memberId: number, user: string, poId: number): Promise<ClosingPo | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND a.PurchaseOrderID1 = @poId`, { memberId, user, poId });
	return rows[0] ? mapPo(rows[0]) : undefined;
}

/** tPurchaseOrder_Closing2 grid1. */
export async function listClosingPoLines(memberId: number, poId: number): Promise<ClosingPoLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT pl.PurchaseOrderID2, pl.StokID, p.NamaProduk, ISNULL(pl.Qty, 0) AS Qty, ${RECEIVED('pl')} AS QtyTerima
		 FROM dbo.tPurchaseOrder2 pl
		 INNER JOIN dbo.tPurchaseOrder1 h ON h.PurchaseOrderID1 = pl.PurchaseOrderID1
		 LEFT JOIN dbo.mProduk p ON p.IDProduk = pl.IDProduk
		 WHERE h.MemberID = @memberId AND pl.PurchaseOrderID1 = @poId
		 ORDER BY pl.PurchaseOrderID2`,
		{ memberId, poId }
	);
	return rows.map((r) => ({
		id: String(r.PurchaseOrderID2),
		stokId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		qty: n(r.Qty),
		qtyTerima: n(r.QtyTerima),
		sisa: n(r.Qty) - n(r.QtyTerima)
	}));
}

/** "Closing P.O." — StatusSelesai 1, stamped as the old action did (DateDelete / UserDelete). */
export async function closePo(memberId: number, user: string, poId: number): Promise<boolean> {
	return runTx(async (tx) => {
		const r = await new sql.Request(tx)
			.input('memberId', sql.Int, memberId)
			.input('user', sql.VarChar(50), user)
			.input('poId', sql.BigInt, poId)
			.query(
				`UPDATE a SET StatusSelesai = 1, DateDelete = GETDATE(), UserDelete = @user
				 FROM dbo.tPurchaseOrder1 a WITH (UPDLOCK)
				 WHERE a.MemberID = @memberId AND a.PurchaseOrderID1 = @poId AND ${SCOPE};
				 SELECT @@ROWCOUNT AS n;`
			);
		return n(r.recordset[0]?.n) > 0;
	});
}
