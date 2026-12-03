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
