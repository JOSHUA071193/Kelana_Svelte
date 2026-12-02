/**
 * Report › Purchase › Daftar Purchase Order (COT ReportPUR1 → ReportPUR0 form: Cabang, Daftar P.O
 * from sp_retrieve_daftar_po, and the picked PO's items from ReportPUR3). The period is one month,
 * kept in aspnet_Users_Parameters.Periode like the old "Pilih Periode" dialog.
 */
export const STATUS_PO = [
	{ value: 'Open', label: 'Open' },
	{ value: 'Full Closing', label: 'Full Closing' },
	{ value: 'Force Closing', label: 'Force Closing' }
] as const;

export interface DaftarPoRow {
	/** PurchaseOrderID1 */
	id: string;
	/** yyyy-mm-dd */
	tgl: string;
	orderId: string;
	jenisTransaksi: string;
	namaPrinsipal: string;
	/** "Nama Institusi": the customer of the Pra PO the order came from. */
	customerName: string;
	statusSelesai: boolean;
	/** Open / Full Closing / Force Closing */
	statusPo: string;
}

/** ReportPUR3: one PO line with what has been received against it. */
export interface DaftarPoItem {
	/** PurchaseOrderID2 */
	id: string;
	stokId: string;
	namaProduk: string;
	qtyPo: number;
	qtyTerima: number;
	qtySisa: number;
}

export type DaftarPoQty = { qtyPo: number; qtyTerima: number; qtySisa: number };

/** One PO of the printed report (rpt_pur_cetak_PO2.mrt). */
export interface DaftarPoPrint extends DaftarPoRow {
	items: DaftarPoItem[];
	totals: DaftarPoQty;
}
