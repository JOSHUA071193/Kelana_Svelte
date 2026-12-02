/**
 * Penerimaan Pembelian Barang (COT Purchase22: tLBM0/1/2 and the History tab) — header
 * `dbo.tStok1` (JenisDokumen '01-BELI'), lines `dbo.tStok2` (TipeTrans '+'). A receipt is made
 * against one processed, unfinished Purchase Order; each line takes one of its P.O lines with the
 * P.O's price and potongan, for no more than what is still to be received. "Approved Dokumen
 * Penerimaan Barang" numbers it <Initial>/yyMM/LBM/nnnn, books the TipeTrans '02' row in tAP_TRANS
 * and closes the P.O once everything is in (sp_Approved_LBM). The warehouse stock follows through
 * the tStok1 / tStok2 triggers.
 */
export type Option = { value: string; label: string };

export type LbmTab = 'draft' | 'history';

export interface Penerimaan {
	/** StokID1 */
	id: string;
	/** LBM ID# ('-' until approved). */
	orderId: string;
	/** yyyy-mm-dd */
	tgl: string;
	/** Purchase Order ID#: the P.O's number. */
	orderReff: string;
	purchaseOrderId1: string;
	prinsipalId: string;
	namaPrinsipal: string;
	supplierId: string;
	namaSupplier: string;
	gudangId: string;
	namaGudang: string;
	sjSupplier: string;
	keterangan: string;
	totalQty: number;
	totalKotor: number;
	totalNetto: number;
}

export interface PenerimaanLine {
	/** StokID2 */
	id: string;
	produkId: string;
	namaProduk: string;
	satKecil: string;
	qty: number;
	hrg: number;
	kotor: number;
	pot1: number;
	pot2: number;
	pot: number;
	netto: number;
}

/** One row of the P.O lookup (sp_retrieve_PurchaseOrder_LBM): the prinsipal's P.O's with something left to receive. */
export interface LbmPo extends Record<string, string> {
	purchaseOrderId1: string;
	orderId: string;
	tgl: string;
	namaSupplier: string;
	orderReff: string;
	currId: string;
	totalNilai: string;
	tipePo: string;
	/** The suggested warehouse: G04 for a Sales PO Pink, G01 for a Stok one. */
	saranGudangId: string;
	saranNamaGudang: string;
}

/** One row of the P.O line lookup (sp_retrieve_PurchaseOrder_LBM_Detail): what is still to be received. */
export interface LbmPoItem extends Record<string, string> {
	purchaseOrderId2: string;
	produkId: string;
	namaProduk: string;
	satKecil: string;
	hrgKecil: string;
	qtySisa: string;
	pot1: string;
	pot2: string;
	pot2Netto: string;
	/** Display text of the numbers above. */
	hrgText: string;
	sisaText: string;
}
