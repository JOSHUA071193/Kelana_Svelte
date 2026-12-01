/**
 * Generate Uang Muka Penjualan (COT Sales216: tAR_UM0/1/1_History) — a down payment is one
 * `dbo.tAR_TRANS` row, TipeTrans '01' and StatusDP 1, for a KONTRAK sales order. A draft is
 * StatusProses 0; "Approved Dokumen" numbers it <Initial>/yyMM/UMP/nnnn (StatusProses 1, the
 * History tab). Kwitansi › Uang Muka receipts these.
 */
export type UmTab = 'uang-muka' | 'history';

export interface UangMuka {
	/** ARID. */
	id: string;
	buktiId: string;
	/** yyyy-MM-dd */
	tgl: string;
	tglJthTempo: string;
	customerId: string;
	customerName: string;
	salesOrderId1: string;
	/** The sales order's number. */
	orderReff: string;
	/** The sales order's own reference. */
	buktiReff: string;
	currId: string;
	ppn: number;
	totalKotor: number;
	totalPotongan: number;
	totalPPN: number;
	totalNetto: number;
	keterangan: string;
}

export interface UmCustomer extends Record<string, string> {
	customerId: string;
	customerName: string;
	tipeHarga: string;
}

/** dropdown_SalesOrder_UangMuka: the customer's open KONTRAK sales orders. */
export interface UmSo extends Record<string, string> {
	salesOrderId1: string;
	orderId: string;
	tgl: string;
	orderReff: string;
	ppn: string;
	currId: string;
	total: string;
}

/** The old Calculate rule: PPN = round(Kotor × %PPN), Netto = Kotor + PPN. */
export function computeUm(kotor: number, ppn: number): { totalPPN: number; totalNetto: number } {
	const totalPPN = Math.round(kotor * ppn * 0.01);
	return { totalPPN, totalNetto: Math.round((kotor + totalPPN) * 100) / 100 };
}

export const UM_KETERANGAN = 'UANG MUKA PENJUALAN';
