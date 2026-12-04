/**
 * Nota Debet / Nota Kredit for AR and AP (COT AR03, AR04, AP03, AP04: tAR_NotaDebet,
 * tAR_NotaKredit, tAP_NotaDebet, tAP_NotaKredit). A nota is one `tAR_TRANS` (customer) or
 * `tAP_TRANS` (supplier) row, TipeTrans '01', ReffDokumen ND / NK. A draft is StatusProses 0,
 * BuktiID '-'; "Approved Dokumen" (sp_Approved_ar|ap_notadebet|notakredit) numbers it
 * <Initial>/yyMM/NTD|NTK/nnnn and sets StatusProses 1 (the History tab). Nota Kredit keeps Total
 * Kotor and Total Potongan negative.
 */
export type NotaKind = 'ar-nd' | 'ar-nk' | 'ap-nd' | 'ap-nk';
export type NotaTab = 'draft' | 'history';

export interface NotaKindMeta {
	title: string;
	path: string;
	side: 'AR' | 'AP';
	reff: 'ND' | 'NK';
	/** Nota Kredit: Kotor and Potongan are kept as abs(x) × -1. */
	negative: boolean;
	party: 'Customer' | 'Supplier';
}

export const NOTA_KIND: Record<NotaKind, NotaKindMeta> = {
	'ar-nd': { title: 'Nota Debet', path: '/ar/nota-debet', side: 'AR', reff: 'ND', negative: false, party: 'Customer' },
	'ar-nk': { title: 'Nota Kredit', path: '/ar/nota-kredit', side: 'AR', reff: 'NK', negative: true, party: 'Customer' },
	'ap-nd': { title: 'Nota Debet', path: '/ap/nota-debet', side: 'AP', reff: 'ND', negative: false, party: 'Supplier' },
	'ap-nk': { title: 'Nota Kredit', path: '/ap/nota-kredit', side: 'AP', reff: 'NK', negative: true, party: 'Supplier' }
};

export interface Nota {
	/** ARID / APID. */
	id: string;
	buktiId: string;
	/** yyyy-MM-dd */
	tgl: string;
	tglJthTempo: string;
	partyId: string;
	partyName: string;
	orderReff: string;
	buktiReff: string;
	ppn: number;
	currId: string;
	totalKotor: number;
	totalPotongan: number;
	totalPPN: number;
	totalNetto: number;
	accountId: string;
	accountName: string;
	keterangan: string;
}

export type NotaTotals = { totalKotor: number; totalPotongan: number; totalPPN: number; totalNetto: number };

/** dropdown_Customer / ddw_mSupplier. */
export interface NotaParty extends Record<string, string> {
	partyId: string;
	partyName: string;
	info: string;
}

/** dropdown_GL_Perkiraan: the member's active, posted GL accounts. */
export interface NotaAccount extends Record<string, string> {
	accountNo: string;
	accountName: string;
	tipeAccount: string;
	currId: string;
}

export interface NotaLookups {
	ppn: number;
	currencies: string[];
}

/**
 * The old Calculate rule, for the form's preview (the server computes the stored values in SQL):
 * Kredit negates Kotor and Potongan; PPN = round((Kotor - Potongan) × %PPN, 0);
 * Netto = Kotor - Potongan + PPN.
 */
export function computeNota(kotor: number, potongan: number, ppn: number, negative: boolean) {
	const k = negative ? -Math.abs(kotor) || 0 : kotor;
	const p = negative ? -Math.abs(potongan) || 0 : potongan;
	const base = Math.round((k - p) * 100) / 100;
	const raw = (base * ppn) / 100;
	const totalPPN = (Math.sign(raw) * Math.round(Math.abs(raw) + 1e-9)) || 0;
	return { totalKotor: k, totalPotongan: p, totalPPN, totalNetto: Math.round((base + totalPPN) * 100) / 100 };
}
