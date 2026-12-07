/**
 * Report › Sales › Daftar Sales Order (COT ReportSales1, rpt_sales_daftar_SO.mrt,
 * sp_rpt_sales_daftar_SO): every line of the member's processed Sales Orders (StatusProses 9,
 * StatusOrder MANUAL / KONTRAK) dated in the range. One row per tSalesOrder2 line.
 */
export interface DaftarSoLine {
	/** SalesOrderID2 (an order without lines gets `o<SalesOrderID1>`). */
	id: string;
	soId: string;
	orderId: string;
	orderReff: string;
	/** yyyy-mm-dd */
	tgl: string;
	ppn: number;
	statusOrder: string;
	keterangan: string;
	customerName: string;
	namaSalesman: string;
	namaDivisi: string;
	namaGudang: string;
	namaPrinsipal: string;
	namaProduk: string;
	currId: string;
	hrgKecil: number;
	qty: number;
	kotor: number;
	pot: number;
	netto: number;
}

export type DaftarSoTotals = { qty: number; kotor: number; pot: number; netto: number };

/** One order of the printed report: its lines and the order totals the report prints once. */
export interface DaftarSoOrder {
	soId: string;
	orderId: string;
	tgl: string;
	lines: DaftarSoLine[];
	totals: DaftarSoTotals;
}

/**
 * Report › Stok Akhir Barang (COT ReportINV2_StokAkhir_BJ1, also used by Purchase and Inventory):
 * the member's active finished-goods warehouses (TipeGudang `*-BJ`), and for the picked one its
 * mProduk_AkhirGudang rows.
 */
export interface GudangBj {
	gudangId: string;
	namaGudang: string;
}

export interface StokAkhirRow {
	/** IDProduk */
	id: string;
	gudangId: string;
	namaGudang: string;
	namaPrinsipal: string;
	produkId: string;
	namaProduk: string;
	qtyAkhir: number;
}
