import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { BarangMasukItem, BarangMasukPrint, BarangMasukRow } from '$lib/types/report-inventory';

/**
 * Laporan Barang Masuk — see $lib/types/report-inventory. The list is sp_retrieve_daftar_lbm: the
 * member's approved receipts (tStok1 '01-BELI', StatusProses 1) dated in the saved month, with the
 * supplier, receiving warehouse, the P.O's date and its Pra PO's Jenis Transaksi and customer.
 * Every join is also matched on MemberID (the procedure left that to the Cabang filter).
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => Number(v ?? 0) || 0;
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);

const FROM = `FROM dbo.tStok1 a
	INNER JOIN dbo.mSupplier b WITH (NOLOCK) ON b.MemberID = a.MemberID AND b.SupplierID = a.SupplierID
	LEFT JOIN dbo.mGudang d WITH (NOLOCK) ON d.MemberID = a.MemberID AND d.GudangID = a.GudangIDTujuan
	LEFT JOIN dbo.tPurchaseOrder1 e WITH (NOLOCK) ON e.MemberID = a.MemberID AND e.PurchaseOrderID1 = a.Link_PurchaseOrderID1
	LEFT JOIN dbo.tPraPurchaseOrder1 f WITH (NOLOCK) ON f.PraPOID1 = e.Link_PraPOID1
	LEFT JOIN dbo.mCustomer g WITH (NOLOCK) ON g.MemberID = a.MemberID AND g.CustomerID = f.CustomerID
	WHERE a.MemberID = @memberId AND a.JenisDokumen = '01-BELI' AND a.StatusProses = 1`;
const IN_MONTH = ` AND a.Tgl >= @awal AND a.Tgl < DATEADD(month, 1, @awal)`;

const SELECT = `a.StokID1, a.OrderID, a.Tgl AS TglTerimaBarang, a.OrderReff AS NoPO, e.Tgl AS TglPO, a.SJSupplier, b.NamaSupplier,
	d.NamaGudang AS NamaGudangTerima, f.JenisTransaksi, g.CustomerName`;

const COLUMN_MAP: SqlColumnMap = {
	orderId: 'a.OrderID',
	tglTerima: 'a.Tgl',
	noPo: 'a.OrderReff',
	tglPo: 'e.Tgl',
	sjSupplier: 'a.SJSupplier',
	namaSupplier: 'b.NamaSupplier',
	namaGudang: 'd.NamaGudang',
	jenisTransaksi: 'f.JenisTransaksi',
	customerName: 'g.CustomerName'
};
const SEARCH = ['a.OrderID', 'a.OrderReff', 'a.SJSupplier', 'b.NamaSupplier', 'd.NamaGudang', 'f.JenisTransaksi', 'g.CustomerName'];

function mapRow(r: Record<string, unknown>): BarangMasukRow {
	return {
		id: String(r.StokID1),
		orderId: s(r.OrderID),
		tglTerima: isoDate(r.TglTerimaBarang),
		noPo: s(r.NoPO),
		tglPo: isoDate(r.TglPO),
		sjSupplier: s(r.SJSupplier),
		namaSupplier: s(r.NamaSupplier),
		namaGudang: s(r.NamaGudangTerima),
		jenisTransaksi: s(r.JenisTransaksi),
		customerName: s(r.CustomerName)
	};
}

/** ReportINV1_LBM1 grid1: the month's receipts under search, filters and sort; newest first, as the procedure. */
export async function listBarangMasuk(memberId: number, periode: string, params: PaginationParams): Promise<PaginatedResult<BarangMasukRow>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, awal: `${periode}-01`, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = IN_MONTH + clauses.map((c) => ` AND ${c}`).join('');
	const order = params.sortBy
		? buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.StokID1 DESC'] })
		: 'a.Tgl DESC, a.StokID1 DESC';

	const total = n((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapRow), total, page, pageSize, totalPages };
}

/** One approved receipt of the member (any month), for the item list under the grid. */
export async function getBarangMasuk(memberId: number, id: number): Promise<BarangMasukRow | null> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND a.StokID1 = @id`, { memberId, id });
	return rows[0] ? mapRow(rows[0]) : null;
}

/* ---- Detail Barang (ReportINV1_LBM2) -------------------------------------------------------- */

const ITEMS = `SELECT x.StokID1, x.StokID2, x.StokID, c.NamaProduk, ISNULL(x.Qty, 0) AS Qty
	FROM dbo.tStok2 x
	INNER JOIN dbo.tStok1 a ON a.StokID1 = x.StokID1
	LEFT JOIN dbo.mProduk c WITH (NOLOCK) ON c.MemberID = a.MemberID AND c.IDProduk = x.IDProduk`;

const mapItem = (r: Record<string, unknown>): BarangMasukItem => ({ id: String(r.StokID2), stokId: s(r.StokID), namaProduk: s(r.NamaProduk), qty: n(r.Qty) });

export async function listBarangMasukItems(memberId: number, id: number): Promise<BarangMasukItem[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`${ITEMS} WHERE a.MemberID = @memberId AND a.JenisDokumen = '01-BELI' AND a.StatusProses = 1 AND x.StokID1 = @id ORDER BY x.StokID2`,
		{ memberId, id }
	);
	return rows.map(mapItem);
}

/* ---- Print Laporan (rpt_inv_daftar_LBM2.mrt / sp_rpt_inv_daftar_LBM2) ----------------------- */

/** Every receipt of the month that has items, with them, newest first (the procedure joined the lines). */
export async function getBarangMasukReport(memberId: number, periode: string): Promise<BarangMasukPrint[]> {
	const bound = { memberId, awal: `${periode}-01` };
	const [heads, lines] = await Promise.all([
		queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM}${IN_MONTH} ORDER BY a.Tgl DESC, a.StokID1 DESC`, bound),
		queryWith<Record<string, unknown>>(`${ITEMS} WHERE x.StokID1 IN (SELECT a.StokID1 ${FROM}${IN_MONTH}) ORDER BY x.StokID2`, bound)
	]);
	const byLbm = new Map<string, BarangMasukItem[]>();
	for (const r of lines) {
		const key = String(r.StokID1);
		const list = byLbm.get(key) ?? [];
		list.push(mapItem(r));
		byLbm.set(key, list);
	}
	return heads
		.map((h) => {
			const row = mapRow(h);
			const items = byLbm.get(row.id) ?? [];
			return { ...row, items, totalQty: items.reduce((t, i) => t + i.qty, 0) };
		})
		.filter((r) => r.items.length > 0);
}
