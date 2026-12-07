/**
 * Report › Inventory › Laporan Barang Masuk (COT ReportINV1 → ReportINV1_LBM0: Cabang, the
 * month's approved receipts from sp_retrieve_daftar_lbm, and the picked receipt's items from
 * ReportINV1_LBM2). The month is the user's saved Periode, like the old "Pilih Periode" dialog.
 */
export interface BarangMasukRow {
	/** StokID1 */
	id: string;
	/** No. Transaksi: the LBM number. */
	orderId: string;
	/** yyyy-mm-dd */
	tglTerima: string;
	noPo: string;
	tglPo: string;
	sjSupplier: string;
	namaSupplier: string;
	namaGudang: string;
	/** Jenis P.O: the Pra PO's Jenis Transaksi. */
	jenisTransaksi: string;
	/** Nama Institusi: the Pra PO's customer. */
	customerName: string;
}

export interface BarangMasukItem {
	/** StokID2 */
	id: string;
	stokId: string;
	namaProduk: string;
	qty: number;
}

/** One receipt of rpt_inv_daftar_LBM2.mrt: its header, items and Sub Total. */
export interface BarangMasukPrint extends BarangMasukRow {
	items: BarangMasukItem[];
	totalQty: number;
}

/**
 * Report › Inventory › Kartu Stok Barang (COT ReportINV3 → ReportINV3_KartuBrg0): one product in
 * one warehouse for one month — its opening stock (ReportINV3_KartuBrg1, TF_Produk_Gudang_RB) and
 * every stock movement of the month with a running balance (ReportINV3_KartuBrg2,
 * sp_rpt_inv_KartuStok). The product, warehouse and month are the user's saved choice (the old
 * "Pilih Data" dialog: aspnet_Users_Parameters LineID2, GudangID, Periode).
 */
export interface KartuStokPilihan {
	/** IDProduk, 0 when none is picked yet. */
	idProduk: number;
	gudangId: string;
	/** yyyy-mm */
	periode: string;
}

export interface KartuStokHead {
	gudangId: string;
	namaGudang: string;
	namaPrinsipal: string;
	produkId: string;
	namaProduk: string;
	/** Qty Awal: mProduk_AwalGudang of the month's first day. */
	qtyAwal: number;
}

export interface KartuStokRow {
	/** Row number in the card's order, as a key. */
	id: string;
	/** yyyy-mm-dd */
	tgl: string;
	/** No. Bukti */
	orderId: string;
	keterangan: string;
	qtyIn: number;
	qtyOut: number;
	/** Qty Awal plus every IN minus OUT up to and including this row. */
	saldo: number;
}

export interface KartuStokLookups {
	prinsipal: { prinsipalId: string; namaPrinsipal: string }[];
	produk: { idProduk: string; produkId: string; namaProduk: string; prinsipalId: string; namaPrinsipal: string }[];
	gudang: { gudangId: string; namaGudang: string }[];
}

/**
 * Report › Inventory › Mutasi Barang (COT ReportINV4 → ReportINV4_MutasiStok0): every product of
 * the member in one warehouse with its opening stock and movements (ReportINV4_MutasiStok2,
 * TF_Produk_Gudang_RB). The month and warehouse are the user's saved Periode and GudangID
 * (ReportINV4_MutasiStok1, shared with Kartu Stok Barang).
 */
export interface MutasiPilihan {
	gudangId: string;
	/** yyyy-mm */
	periode: string;
}

export interface MutasiRow {
	/** IDProduk */
	id: string;
	namaPrinsipal: string;
	produkId: string;
	namaProduk: string;
	qtyAwal: number;
	qtyMasuk: number;
	qtyKeluar: number;
	qtyAkhir: number;
}

/** Sums of the four quantities over every row the search and filters leave. */
export type MutasiTotals = {
	qtyAwal: number;
	qtyMasuk: number;
	qtyKeluar: number;
	qtyAkhir: number;
};
