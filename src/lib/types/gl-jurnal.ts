/**
 * Jurnal G/L (COT GL01-05): Jurnal Memorial (tGL_Memorial1/2), Penerimaan / Pengeluaran Kas
 * (tKASIN / tKASOUT _Jurnal1/2) and Penerimaan / Pengeluaran Bank (tBANKIN / tBANKOUT). Every one
 * is a GLJurnal1 header (TipeDokumen MEMORIAL / KASIN / KASOUT / BANKIN / BANKOUT) with GLJurnal2
 * lines; StatusPosted 0 is the draft tab, 1 the History.
 *
 * A Kas / Bank journal's header is itself the kas / bank side (Nilai on the debit for IN, the
 * credit for OUT); its lines carry the other side. "1. PEMINDAHBUKUAN" moves the amount to another
 * kas / bank account (the lawan): Approved posts the ayat-silang line and the lawan's journal.
 * "2. PENERIMAAN PIUTANG" / "2. PEMBAYARAN HUTANG" lines can settle an invoice (ARID / APID).
 */
export type GlKind = 'memorial' | 'kasin' | 'kasout' | 'bankin' | 'bankout';
export type GlTab = 'draft' | 'history';

export interface GlMeta {
	title: string;
	path: string;
	tipeDokumen: string;
	/** null for Memorial: no kas / bank header. */
	dir: 'in' | 'out' | null;
	/** mAccount.TipeAccount of the header's account. */
	accountType: 'KAS' | 'BANK' | null;
	/** Label of the header's account. */
	accountLabel: string;
	nilaiLabel: string;
	jenisOptions: string[];
	/** The Jenis Transaksi whose lines settle an invoice, and the account type that does it. */
	settleJenis: string;
	settleAccount: string;
	party: 'Customer' | 'Supplier' | null;
}

export const PEMINDAHBUKUAN = '1. PEMINDAHBUKUAN';

const IN = ['1. PEMINDAHBUKUAN', '2. PENERIMAAN PIUTANG', '3. PENERIMAAN LAIN-LAIN'];
const OUT = ['1. PEMINDAHBUKUAN', '2. PEMBAYARAN HUTANG', '3. PENGELUARAN LAIN-LAIN'];
const inMeta = { dir: 'in', jenisOptions: IN, settleJenis: IN[1], settleAccount: 'PIUTANG DAGANG', party: 'Customer', nilaiLabel: 'Nominal Penerimaan' } as const;
const outMeta = { dir: 'out', jenisOptions: OUT, settleJenis: OUT[1], settleAccount: 'HUTANG DAGANG', party: 'Supplier', nilaiLabel: 'Nominal Pengeluaran' } as const;

export const GL: Record<GlKind, GlMeta> = {
	memorial: {
		title: 'Jurnal Memorial',
		path: '/gl/jurnal-memorial',
		tipeDokumen: 'MEMORIAL',
		dir: null,
		accountType: null,
		accountLabel: '',
		nilaiLabel: '',
		jenisOptions: ['MEMORIAL'],
		settleJenis: '',
		settleAccount: '',
		party: null
	},
	kasin: { ...inMeta, jenisOptions: [...IN], title: 'Penerimaan Kas', path: '/gl/penerimaan-kas', tipeDokumen: 'KASIN', accountType: 'KAS', accountLabel: 'Account Kas#' },
	kasout: { ...outMeta, jenisOptions: [...OUT], title: 'Pengeluaran Kas', path: '/gl/pengeluaran-kas', tipeDokumen: 'KASOUT', accountType: 'KAS', accountLabel: 'Account Kas#' },
	bankin: { ...inMeta, jenisOptions: [...IN], title: 'Penerimaan Bank', path: '/gl/penerimaan-bank', tipeDokumen: 'BANKIN', accountType: 'BANK', accountLabel: 'Account Bank#' },
	bankout: { ...outMeta, jenisOptions: [...OUT], title: 'Pengeluaran Bank', path: '/gl/pengeluaran-bank', tipeDokumen: 'BANKOUT', accountType: 'BANK', accountLabel: 'Account Bank#' }
};

export interface GlJurnal {
	/** GLJurnal1.JurnalID1. */
	id: string;
	/** yyyy-MM-dd */
	tgl: string;
	noVoucher: string;
	jenisTransaksi: string;
	/** The kas / bank account ('' on Memorial). */
	accountId: string;
	accountName: string;
	currId: string;
	rateRp: number;
	/** CustomerID (IN) / SupplierID (OUT). */
	partyId: string;
	partyName: string;
	lawanId: string;
	lawanName: string;
	nilai: number;
	/** DebetRp (IN) / KreditRp (OUT): Nilai × rate. */
	nilaiRp: number;
	keterangan: string;
	totalDebet: number;
	totalKredit: number;
	totalBalance: number;
	lineCount: number;
}

export type GlTotals = { nilaiRp: number; totalDebet: number; totalKredit: number; totalBalance: number };

export interface GlLine {
	/** GLJurnal2.JurnalID2. */
	id: string;
	lineNo: number;
	accountId: string;
	accountName: string;
	tipeAccount: string;
	currId: string;
	rateRp: number;
	debet: number;
	debetRp: number;
	kredit: number;
	kreditRp: number;
	keterangan: string;
	/** ARID / APID of the settled invoice; '' when none. */
	docId: string;
	statusDokumen: string;
	noFaktur: string;
	nilaiTagihan: number;
	nilaiPembayaran: number;
	cc: string;
	ccName: string;
	cf: string;
	cfName: string;
}

/** dropdown_GL_Perkiraan (sp_retrieve_daftar_perkiraan), and the kas / bank lists. */
export interface GlAccount extends Record<string, string> {
	accountNo: string;
	accountName: string;
	tipeAccount: string;
	currId: string;
}

/** dropdown_AR_Customer / dropdown_AP_Supplier. */
export interface GlParty extends Record<string, string> {
	partyId: string;
	partyName: string;
	address: string;
}

/** dropdown_CC / dropdown_CF (sp_retrieve_daftar_cc / _cf). */
export interface GlCostAccount extends Record<string, string> {
	accountNo: string;
	accountName: string;
}

/** dropdown_sisa_ar / dropdown_sisa_ap (sp_retrive_sisa_ar / _ap): the party's open invoices. */
export interface GlSisa extends Record<string, string> {
	docId: string;
	noBukti: string;
	tipeDokumen: string;
	keterangan: string;
	sisa: string;
}

/** The header form's choices for a new journal: the CC / CF flags and the default account. */
export interface GlFlags {
	flagCC: boolean;
	flagCF: boolean;
}

/** Rp = amount × rate, RP at rate 1 (the old Calculate rules). */
export function toRp(currId: string, value: number, rate: number): number {
	return Math.round((currId === 'RP' ? value : value * rate) * 100) / 100;
}
