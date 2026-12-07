/**
 * Pengeluaran Retur Pembelian (COT Purchase23: tLBK0/1/2 and the History tab) — header
 * `dbo.tStok1` (JenisDokumen '51-RETUR BELI'), lines `dbo.tStok2` (TipeTrans '-': out of the
 * warehouse). A return is made against one processed P.O of a prinsipal; its lines are products of
 * that divisi and prinsipal. "Approved Dokumen Pengeluaran Retur Barang" numbers it
 * <Initial>/yyMM/LBK/nnnn and books the TipeTrans '52' row in tAP_TRANS (sp_Approved_LBK), which
 * Akuisisi Faktur then nets against the P.O's LBM. The stock follows through the tStok triggers.
 */
export type Option = { value: string; label: string };

export type ReturTab = 'draft' | 'history';

export interface Retur {
	/** StokID1 */
	id: string;
	/** LBK ID# ('-' until approved). */
	orderId: string;
	tgl: string;
	/** Reff. PO#: the P.O's number. */
	orderReff: string;
	purchaseOrderId1: string;
	prinsipalId: string;
	namaPrinsipal: string;
	supplierId: string;
	namaSupplier: string;
	divisiId: string;
	gudangId: string;
	namaGudang: string;
	keterangan: string;
	totalQty: number;
	totalKotor: number;
	totalNetto: number;
}

export interface ReturLine {
	/** StokID2 */
	id: string;
	gudangId: string;
	produkId: string;
	namaProduk: string;
	satBesar: string;
	hrgBesar: number;
	isiBesar: number;
	satKecil: string;
	qty: number;
	hrg: number;
	kotor: number;
	pot1: number;
	pot2: number;
	pot: number;
	netto: number;
}

/** sp_retrieve_PurchaseOrder_LBK for one prinsipal: its processed P.O's and the prinsipal's warehouse. */
export interface ReturPo extends Record<string, string> {
	purchaseOrderId1: string;
	orderId: string;
	tgl: string;
	supplierId: string;
	namaSupplier: string;
	orderReff: string;
	divisiId: string;
	keterangan: string;
	currId: string;
	totalNilai: string;
	gudangId: string;
	namaGudang: string;
}

/** ddw_mProduk_by_Divisi_dan_Prinsipal: the return's products and their stock in its warehouse. */
export interface ReturProduk extends Record<string, string> {
	idProduk: string;
	produkId: string;
	namaProduk: string;
	satBesar: string;
	satKecil: string;
	isiBesar: string;
	/** Harga Beli (per Sat Kecil). */
	hargaBeli: string;
	qtyAkhir: string;
	hrgText: string;
	akhirText: string;
}

/**
 * The old Calculate rule: Harga Kecil = Harga Besar / Isi Besar, Qty = Qty Besar × Isi + Qty Kecil,
 * Kotor = Qty Besar × Harga Besar + Qty Kecil × Harga Kecil. The return form has no potongan
 * (% Pot-1 / Pot-2 stay 0), so Netto = Kotor.
 */
export function computeReturLine(qty1: number, qty3: number, hrgBesar: number, isiBesar: number) {
	const isi = isiBesar > 0 ? isiBesar : 1;
	const hrgKecil = hrgBesar / isi;
	const r2 = (v: number) => Math.round(v * 100) / 100;
	const kotor = r2(qty1 * hrgBesar + qty3 * hrgKecil);
	return { qty: qty1 * isi + qty3, hrgKecil: r2(hrgKecil), kotor, pot: 0, netto: kotor };
}
