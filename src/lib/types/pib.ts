/**
 * PIB Import (COT PIB11, controllers tAP_PIB1 / tAP_PIB2 and their _History twins).
 *
 * A PIB (Pemberitahuan Impor Barang) records the customs declaration of a foreign-currency P.O
 * that has been received (has an LBM): the order / insurance / freight values in the P.O currency,
 * the rate, and the % of each import levy. "Approved Dokumen" (sp_approved_tPIB_Import_detail)
 * converts the values to rupiah and computes each levy; an approved PIB is what Akuisisi Faktur
 * needs before it can bill the P.O.
 */

export type PibTab = 'draft' | 'history';

/** The seven levies: the % column, its "% Pembayaran" column and its rupiah column. */
export const PUNGUTAN = [
	{ key: 'bm', label: 'BM' },
	{ key: 'bmKite', label: 'BM KITE' },
	{ key: 'bmt', label: 'BMT' },
	{ key: 'cukai', label: 'CUKAI' },
	{ key: 'pph', label: 'PPH' },
	{ key: 'ppn', label: 'PPN' },
	{ key: 'ppnBm', label: 'PPN BM' }
] as const;
export type PungutanKey = (typeof PUNGUTAN)[number]['key'];

export interface PibLevy {
	/** % pungutan. */
	persen: number;
	/** % pembayaran (StatusBayar…). */
	bayar: number;
	/** Rupiah amount, set by Approve. */
	rp: number;
}

export interface Pib {
	id: string;
	purchaseOrderId1: string;
	orderId: string;
	supplierId: string;
	namaSupplier: string;
	pibNo: string;
	tglPib: string;
	currId: string;
	rateRp: number;
	totalOrder: number;
	totalAssuransi: number;
	totalFreight: number;
	totalPabean: number;
	levies: Record<PungutanKey, PibLevy>;
	/** Rupiah values, set by Approve. */
	totalOrderRp: number;
	totalAssuransiRp: number;
	totalFreightRp: number;
	totalPabeanRp: number;
	totalPungutan: number;
}

/** dropdown_po_belum_pib (sp_retrieve_po_belum_pib): foreign-currency P.O's with an LBM and no PIB yet. */
export type PibPo = {
	purchaseOrderId1: string;
	orderId: string;
	tgl: string;
	supplierId: string;
	namaSupplier: string;
	currId: string;
	totalNetto: string;
	nettoText: string;
};

/** tAP_PIB2: the received items (the P.O's LBM lines). */
export interface PibItem {
	id: string;
	stokId: string;
	namaProduk: string;
	qty: number;
	hrg: number;
	netto: number;
}

/** The old New rule's defaults: rate 1, values 0, every levy paid 100 %. */
export const PIB_DEFAULT_BAYAR = 100;

/** Rule r102: Total Pabean = Order + Asuransi + Freight. */
export const totalPabean = (order: number, assuransi: number, freight: number) => Math.round((order + assuransi + freight) * 100) / 100;
