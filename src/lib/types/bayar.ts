/**
 * Pembayaran Piutang Dagang & Uang Muka Penjualan (COT AR05: tAR_Bayar1/2) and Pembayaran Hutang
 * Dagang & Uang Muka Pembelian (AP05: tAP_Bayar1/2). A payment is a header in tARBayar1 /
 * tAPBayar1 (one customer / supplier, one kas/bank account, the amount received / paid) with lines
 * in tARBayar2 / tAPBayar2: PIUTANG / HUTANG lines settle an approved invoice, ACCOUNT lines go to
 * another GL account. Selisih = Nilai Pembayaran - (Total Piutang/Hutang + Total Lain-lain).
 * "Approved Dokumen" (sp_Approved_Pembayaran_piutang / _hutang) posts the GL journal, numbers the
 * payment with the journal's voucher and moves it to History (StatusProses 1).
 */
export type BayarSide = 'ar' | 'ap';
export type BayarTab = 'draft' | 'history';

export interface BayarMeta {
	title: string;
	path: string;
	party: 'Customer' | 'Supplier';
	/** The line kind that settles an invoice. */
	jenisDoc: 'PIUTANG' | 'HUTANG';
	/** Label of the header's settled total and the line's amount. */
	docLabel: 'Piutang' | 'Hutang';
	tipeDagang: string;
}

export const BAYAR: Record<BayarSide, BayarMeta> = {
	ar: {
		title: 'Pembayaran Piutang Dagang & Uang Muka Penjualan',
		path: '/ar/pembayaran',
		party: 'Customer',
		jenisDoc: 'PIUTANG',
		docLabel: 'Piutang',
		tipeDagang: 'Bayar Piutang Dagang'
	},
	ap: {
		title: 'Pembayaran Hutang Dagang & Uang Muka Pembelian',
		path: '/ap/pembayaran',
		party: 'Supplier',
		jenisDoc: 'HUTANG',
		docLabel: 'Hutang',
		tipeDagang: 'Bayar Hutang Dagang'
	}
};

export const TIPE_UM = 'Bayar Uang Muka';
export const tipeOptions = (side: BayarSide) => [BAYAR[side].tipeDagang, TIPE_UM];

export interface Bayar {
	/** ARBayar1 / APBayar1. */
	id: string;
	buktiId: string;
	tipeDokumen: string;
	/** yyyy-MM-dd */
	tgl: string;
	kasBank: string;
	kasBankName: string;
	partyId: string;
	partyName: string;
	nilaiPembayaran: number;
	/** NilaiPembayaranARRp / APRp: what the PIUTANG / HUTANG lines settle. */
	nilaiDoc: number;
	nilaiLain: number;
	nilaiSelisih: number;
	keterangan: string;
	lineCount: number;
}

export type BayarTotals = { nilaiPembayaran: number; nilaiDoc: number; nilaiLain: number; nilaiSelisih: number };

export interface BayarLine {
	/** ARBayar2 / APBayar2. */
	id: string;
	jenisDokumen: string;
	accountId: string;
	accountName: string;
	/** ARID / APID of the settled invoice; '' on an ACCOUNT line. */
	docId: string;
	/** The invoice's number. */
	buktiId: string;
	statusDP: string;
	currId: string;
	nilaiAsli: number;
	nilaiPembayaran: number;
	currRate: number;
	nilaiDocRp: number;
	nilaiLainRp: number;
}

/** dropdown_kasbank (view_kasbank): the member's posted KAS / BANK accounts. */
export interface BayarKasBank extends Record<string, string> {
	accountNo: string;
	accountName: string;
	currId: string;
}

/** ddw_mCustomer / ddw_mSupplier. */
export interface BayarParty extends Record<string, string> {
	partyId: string;
	partyName: string;
	info: string;
}

/** dropdown_AR_4_Pembayaran / dropdown_AP_4_Pembayaran: the party's approved invoices. */
export interface BayarInvoice extends Record<string, string> {
	docId: string;
	buktiId: string;
	tgl: string;
	orderReff: string;
	buktiReff: string;
	currId: string;
	totalNetto: string;
	statusDP: string;
}

/** dropdown_GL_Perkiraan. */
export interface BayarAccount extends Record<string, string> {
	accountNo: string;
	accountName: string;
	tipeAccount: string;
	currId: string;
}

/** The line's Calculate rule: Rp = amount (RP) or amount × rate. */
export function lineRp(currId: string, nilai: number, rate: number): number {
	return Math.round((currId === 'RP' ? nilai : nilai * rate) * 100) / 100;
}
