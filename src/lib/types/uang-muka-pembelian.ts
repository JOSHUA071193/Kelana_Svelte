/**
 * Generate Uang Muka Pembelian (COT Purchase24: tAP_UM0/1/1_History) — a down payment to a
 * supplier is one `dbo.tAP_TRANS` row, TipeTrans '01' and StatusDP 1, for a processed, unfinished
 * Purchase Order. A draft is StatusProses 0 and belongs to the user who made it; "Approved
 * Dokumen" numbers it <Initial>/yyMM/UMB/nnnn (StatusProses 1, the History tab) and books its
 * TipeTrans '53' twin, as sp_Approved_APUM does.
 */
export type UmbTab = 'uang-muka' | 'history';

export interface UangMukaPembelian {
	/** APID */
	id: string;
	buktiId: string;
	/** yyyy-MM-dd */
	tgl: string;
	tglJthTempo: string;
	supplierId: string;
	namaSupplier: string;
	purchaseOrderId1: string;
	/** "No. P.O.": the Purchase Order's number. */
	orderReff: string;
	/** "Reff P.O. Pink": the Purchase Order's own reference. */
	buktiReff: string;
	currId: string;
	ppn: number;
	totalKotor: number;
	totalPotongan: number;
	totalPPN: number;
	totalNetto: number;
	keterangan: string;
}

export interface UmbSupplier extends Record<string, string> {
	supplierId: string;
	namaSupplier: string;
	currId: string;
	namaPrinsipal: string;
}

/** dropdown_PurchaseOrder_UangMuka: the supplier's processed P.O's that are not finished. */
export interface UmbPo extends Record<string, string> {
	purchaseOrderId1: string;
	orderId: string;
	tgl: string;
	orderReff: string;
	ppn: string;
	currId: string;
	/** Total Kontrak (lines' Netto + Biaya Impor), as text for the lookup; `totalKontrak` the number. */
	total: string;
	totalKontrak: string;
}

export const UMB_KETERANGAN = 'UANG MUKA PEMBELIAN';
