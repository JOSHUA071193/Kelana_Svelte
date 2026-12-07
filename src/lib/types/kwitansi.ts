/**
 * Kwitansi Penjualan (COT Sales220: tKwitansi0/1/1_Tagihan/1_History/2/2_History) — receipts in
 * `dbo.tKwitansi1` with the invoices they cover in `dbo.tKwitansi2`. Three tabs:
 *   uang-muka  draft receipts for a down payment (TipeKwitansi '1.UANG MUKA', StatusProses 0)
 *   tagihan    draft receipts for invoices (TipeKwitansi '2.TAGIHAN', StatusProses 0)
 *   cetak      processed receipts (StatusProses 1), to view and print
 * "Proses" numbers a draft nnn/<Initial>/KWT/<roman month>/<yyyy> and moves it to Cetak.
 */
export type KwTab = 'uang-muka' | 'tagihan' | 'cetak';

export const TIPE: Record<Exclude<KwTab, 'cetak'>, string> = {
	'uang-muka': '1.UANG MUKA',
	tagihan: '2.TAGIHAN'
};

export interface Kwitansi {
	/** KWID. */
	id: string;
	buktiId: string;
	/** yyyy-MM-dd */
	tgl: string;
	tipeKwitansi: string;
	customerId: string;
	customerName: string;
	namaPenerima: string;
	keterangan: string;
	/** For Uang Muka: the down payment (tAR_TRANS TipeTrans 01) it receipts. */
	arId: string;
	fakturId: string;
	salesOrderId1: string;
	totalNetto: number;
}

/** One invoice a receipt covers (tKwitansi2). */
export interface KwLine {
	/** KWID2. */
	id: string;
	arId: string;
	buktiId: string;
	tgl: string;
	totalNetto: number;
}

/** Customer lookup row (ddw_mCustomer). */
export interface KwCustomer extends Record<string, string> {
	customerId: string;
	customerName: string;
	customerAddress: string;
}

/** A down payment or an invoice to pick (dropdown_kwitansi_uangmuka / dropdown_Kwitansi_Daftar). */
export interface KwPiutang extends Record<string, string> {
	arId: string;
	buktiId: string;
	tgl: string;
	orderReff: string;
	buktiReff: string;
	salesOrderId1: string;
	/** As text for the lookup table; `nilai` is the number. */
	total: string;
	nilai: string;
}

/** What the print page shows (sp_rpt_kwi_cetak). */
export interface KwCetak {
	buktiId: string;
	namaPenerima: string;
	keterangan: string;
	tgl: string;
	totalNetto: number;
	terbilang: string;
	npwp: string;
	bank: string;
	rekeningNo: string;
	rekeningNama: string;
	memberName: string;
	ttd: string;
}
