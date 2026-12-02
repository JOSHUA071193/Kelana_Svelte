import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { DaftarSoLine, DaftarSoOrder, DaftarSoTotals, GudangBj, StokAkhirRow } from '$lib/types/report-sales';

/**
 * Daftar Sales Order — sp_rpt_sales_daftar_SO without the aspnet_Users_Parameters round trip:
 * the member's tSalesOrder1 rows with StatusProses 9 and StatusOrder MANUAL / KONTRAK dated in
 * the range, one row per line (left join, so an order without lines still shows). Every join is
 * also matched on MemberID; the procedure joined mPrinsipal on PrinsipalID alone.
 */
const FROM = `FROM dbo.tSalesOrder1 a
	INNER JOIN dbo.mCustomer b WITH (NOLOCK) ON a.MemberID = b.MemberID AND a.CustomerID = b.CustomerID
	LEFT JOIN dbo.mSalesman c WITH (NOLOCK) ON a.MemberID = c.MemberID AND a.SalesmanID = c.SalesmanID
	LEFT JOIN dbo.mDivisi d WITH (NOLOCK) ON a.MemberID = d.MemberID AND a.DivisiID = d.DivisiID
	LEFT JOIN dbo.mGudang f WITH (NOLOCK) ON a.MemberID = f.MemberID AND a.GudangID = f.GudangID
	LEFT JOIN dbo.tSalesOrder2 h WITH (NOLOCK) ON a.MemberID = h.MemberID AND a.SalesOrderID1 = h.SalesOrderID1
	LEFT JOIN dbo.mProduk i WITH (NOLOCK) ON h.MemberID = i.MemberID AND h.IDProduk = i.IDProduk
	LEFT JOIN dbo.mPrinsipal j WITH (NOLOCK) ON i.MemberID = j.MemberID AND i.PrinsipalID = j.PrinsipalID
	WHERE a.MemberID = @memberId AND a.StatusProses = 9 AND a.StatusOrder IN ('MANUAL', 'KONTRAK')
	  AND a.Tgl BETWEEN @dari AND @sampai`;

const SELECT = `a.SalesOrderID1, h.SalesOrderID2, a.OrderID, a.OrderReff, a.Tgl, a.PPN, a.StatusOrder, a.Keterangan,
	b.CustomerName, c.NamaSalesman, d.NamaDivisi, f.NamaGudang, j.NamaPrinsipal, i.NamaProduk, a.CurrID,
	h.Hrg, h.Qty, h.Kotor, h.Pot, h.Netto`;

const COLUMN_MAP: SqlColumnMap = {
	tgl: 'a.Tgl',
	orderId: 'a.OrderID',
	orderReff: 'a.OrderReff',
	ppn: 'a.PPN',
	customerName: 'b.CustomerName',
	namaSalesman: 'c.NamaSalesman',
	namaPrinsipal: 'j.NamaPrinsipal',
	namaProduk: 'i.NamaProduk',
	keterangan: 'a.Keterangan',
	statusOrder: 'a.StatusOrder',
	currId: 'a.CurrID',
	hrgKecil: 'h.Hrg',
	qty: 'h.Qty',
	kotor: 'h.Kotor',
	pot: 'h.Pot',
	netto: 'h.Netto'
};
const SEARCH = ['a.OrderID', 'a.OrderReff', 'b.CustomerName', 'c.NamaSalesman', 'j.NamaPrinsipal', 'i.NamaProduk', 'a.Keterangan'];

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => Number(v ?? 0) || 0;
const isoDate = (v: unknown) => {
	if (!v) return '';
	const d = new Date(v as string);
	return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

function mapLine(r: Record<string, unknown>): DaftarSoLine {
	return {
		id: r.SalesOrderID2 == null ? `o${r.SalesOrderID1}` : String(r.SalesOrderID2),
		soId: String(r.SalesOrderID1),
		orderId: s(r.OrderID),
		orderReff: s(r.OrderReff),
		tgl: isoDate(r.Tgl),
		ppn: n(r.PPN),
		statusOrder: s(r.StatusOrder),
		keterangan: s(r.Keterangan),
		customerName: s(r.CustomerName),
		namaSalesman: s(r.NamaSalesman),
		namaDivisi: s(r.NamaDivisi),
		namaGudang: s(r.NamaGudang),
		namaPrinsipal: s(r.NamaPrinsipal),
		namaProduk: s(r.NamaProduk),
		currId: s(r.CurrID),
		hrgKecil: n(r.Hrg),
		qty: n(r.Qty),
		kotor: n(r.Kotor),
		pot: n(r.Pot),
		netto: n(r.Netto)
	};
}

/** The grid: lines under the range, search, filters and sort, with sums over every matching line. */
export async function listDaftarSo(
	memberId: number,
	dari: string,
	sampai: string,
	params: PaginationParams
): Promise<PaginatedResult<DaftarSoLine> & { totals: DaftarSoTotals; orders: number }> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, dari, sampai, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${search.replace(/[\\%_[]/g, (c) => `\\${c}`)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	// The report's order: by date; then the order and its lines as entered.
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.Tgl', 'a.SalesOrderID1', 'h.SalesOrderID2'] });

	const sum = (
		await queryWith<Record<string, unknown>>(
			`SELECT COUNT(*) AS n, COUNT(DISTINCT a.SalesOrderID1) AS o, SUM(ISNULL(h.Qty, 0)) AS q, SUM(ISNULL(h.Kotor, 0)) AS k,
			        SUM(ISNULL(h.Pot, 0)) AS p, SUM(ISNULL(h.Netto, 0)) AS t ${FROM}${where}`,
			bound
		)
	)[0];
	const total = n(sum?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 20));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map(mapLine),
		total,
		page,
		pageSize,
		totalPages,
		orders: n(sum?.o),
		totals: { qty: n(sum?.q), kotor: n(sum?.k), pot: n(sum?.p), netto: n(sum?.t) }
	};
}

/** The printed report (rpt_sales_daftar_SO.mrt): every line in the range, grouped by order. */
export async function getDaftarSoReport(memberId: number, dari: string, sampai: string): Promise<DaftarSoOrder[]> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} ORDER BY a.Tgl, a.SalesOrderID1, h.SalesOrderID2`, {
		memberId,
		dari,
		sampai
	});
	const orders = new Map<string, DaftarSoOrder>();
	for (const line of rows.map(mapLine)) {
		let o = orders.get(line.soId);
		if (!o) orders.set(line.soId, (o = { soId: line.soId, orderId: line.orderId, tgl: line.tgl, lines: [], totals: { qty: 0, kotor: 0, pot: 0, netto: 0 } }));
		o.lines.push(line);
		o.totals.qty += line.qty;
		o.totals.kotor += line.kotor;
		o.totals.pot += line.pot;
		o.totals.netto += line.netto;
	}
	return [...orders.values()];
}

/* ---- Stok Akhir Barang (ReportINV2_StokAkhir_BJ1 / _BJ2) ------------------------------------ */

/** ddw_gudang_bj: active warehouses whose TipeGudang ends in -BJ, by code. */
export async function listGudangBj(memberId: number): Promise<GudangBj[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT GudangID, NamaGudang FROM dbo.mGudang
		 WHERE MemberID = @memberId AND StatusAktif = 1 AND TipeGudang LIKE '%-BJ' ORDER BY GudangID`,
		{ memberId }
	);
	return rows.map((r) => ({ gudangId: s(r.GudangID), namaGudang: s(r.NamaGudang) }));
}

/** ReportINV2_StokAkhir_BJ2's command, matched on MemberID, for one warehouse. */
const STOK_FROM = `FROM dbo.mProduk_AkhirGudang b
	INNER JOIN dbo.mProduk a ON a.IDProduk = b.IDProduk AND a.MemberID = b.MemberID
	LEFT JOIN dbo.mGudang c ON c.MemberID = b.MemberID AND c.GudangID = b.GudangID
	LEFT JOIN dbo.mPrinsipal d ON d.MemberID = a.MemberID AND d.PrinsipalID = a.PrinsipalID
	WHERE b.MemberID = @memberId AND b.GudangID = @gudangId`;

const STOK_MAP: SqlColumnMap = {
	namaGudang: 'c.NamaGudang',
	namaPrinsipal: 'd.NamaPrinsipal',
	produkId: 'a.ProdukID',
	namaProduk: 'a.NamaProduk',
	qtyAkhir: 'b.QtyAkhir'
};
const STOK_SEARCH = ['a.ProdukID', 'a.NamaProduk', 'd.NamaPrinsipal'];

export async function listStokAkhir(
	memberId: number,
	gudangId: string,
	params: PaginationParams
): Promise<PaginatedResult<StokAkhirRow> & { totals: { qtyAkhir: number } }> {
	const filter = buildFilterSql(params.filters, STOK_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, gudangId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${search.replace(/[\\%_[]/g, (c) => `\\${c}`)}%`;
		clauses.push(`(${STOK_SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: STOK_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['d.NamaPrinsipal', 'a.NamaProduk', 'a.IDProduk'] });
	const sum = (await queryWith<Record<string, unknown>>(`SELECT COUNT(*) AS n, SUM(ISNULL(b.QtyAkhir, 0)) AS q ${STOK_FROM}${where}`, bound))[0];
	const total = n(sum?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 20));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.IDProduk, b.GudangID, c.NamaGudang, d.NamaPrinsipal, a.ProdukID, a.NamaProduk, b.QtyAkhir
		 ${STOK_FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map((r) => ({
			id: String(r.IDProduk),
			gudangId: s(r.GudangID),
			namaGudang: s(r.NamaGudang),
			namaPrinsipal: s(r.NamaPrinsipal),
			produkId: s(r.ProdukID),
			namaProduk: s(r.NamaProduk),
			qtyAkhir: n(r.QtyAkhir)
		})),
		total,
		page,
		pageSize,
		totalPages,
		totals: { qtyAkhir: n(sum?.q) }
	};
}
