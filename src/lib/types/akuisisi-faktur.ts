/**
 * Akuisisi Faktur Pembelian (COT Purchase25: tAP_AkuisisiFaktur0/1/2 and History) — the supplier's
 * invoice for a Purchase Order whose PIB Import is approved: one `dbo.tAP_TRANS` row, TipeTrans '01'
 * and StatusDP 0, with the P.O's receipts (LBM, TipeTrans 02), returns (LBK, 52) and down payments
 * (UM, 53) listed in `dbo.tAP_TRANS_Detail`. "Generate Detail LBM" fills that list; ticking a row
 * ("Dipilih ?") or deleting one re-totals the invoice; "Approved Dokumen" checks the totals against
 * the ticked rows, keeps only those and closes the invoice (StatusProses 1, the History tab).
 */
export type AfTab = 'draft' | 'history';

export interface AkuisisiFaktur {
	/** APID */
	id: string;
	/** No. Faktur# — the supplier's invoice number, typed in. */
	buktiId: string;
	/** yyyy-mm-dd */
	tgl: string;
	tglJthTempo: string;
	supplierId: string;
	namaSupplier: string;
	purchaseOrderId1: string;
	/** No. P.O. */
	orderReff: string;
	/** No. P.O. Pink */
	buktiReff: string;
	currId: string;
	currRate: number;
	ppn: number;
	totalKotor: number;
	biayaImpor: number;
	totalPotongan: number;
	totalPotonganUM: number;
	totalPPN: number;
	totalNetto: number;
	keterangan: string;
}

export const TIPE_DETAIL: Record<string, string> = { '02': 'LBM', '52': 'LBK', '53': 'UM' };

/** One row of tAP_TRANS_Detail with the document it points at. */
export interface AfDetail {
	/** APID2 */
	id: string;
	pilih: boolean;
	buktiId: string;
	tgl: string;
	tipeTrans: string;
	/** LBM: the supplier's Surat Jalan; LBK: its number; UM: its P.O number. */
	orderReff: string;
	buktiReff: string;
	nilaiKotor: number;
	nilaiPot: number;
	nilaiNetto: number;
	nilaiUM: number;
	/** Total Tagihan: Netto when ticked (draft) / Netto or UM (history). */
	totalNilai: number;
}

export interface AfSupplier extends Record<string, string> {
	supplierId: string;
	namaSupplier: string;
	currId: string;
	namaPrinsipal: string;
}

/** dropdown_PurchaseOrder_Akuisisi_Faktur: the supplier's processed P.O's with an approved PIB. */
export interface AfPo extends Record<string, string> {
	purchaseOrderId1: string;
	orderId: string;
	tgl: string;
	orderReff: string;
	ppn: string;
	currId: string;
	biayaImpor: string;
	/** The PIB's rate, for a currency other than RP. */
	rateRp: string;
	totalKontrak: string;
	totalNilaiLBM: string;
	totalNilaiLBK: string;
	totalNilaiUMB: string;
	/** Display text. */
	kontrakText: string;
	lbmText: string;
	lbkText: string;
	umbText: string;
}

export const AF_KETERANGAN = 'AKUISISI FAKTUR PEMBELIAN';

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * The old Calculate rule of tAP_AkuisisiFaktur1: in RP, PPN = round((Kotor + Biaya Impor − Potongan) ×
 * %PPN) and the rate 1; in another currency no PPN and the PIB's rate. Netto = Kotor + Biaya Impor −
 * Potongan − Potongan UM + PPN; the Rp columns at the rate.
 */
export function computeFaktur(v: { currId: string; rate: number; ppn: number; kotor: number; biayaImpor: number; potongan: number; potonganUM: number }) {
	const rp = v.currId === 'RP';
	const rate = rp ? 1 : v.rate;
	const totalPPN = rp ? Math.round((v.kotor + v.biayaImpor - v.potongan) * (v.ppn / 100)) : 0;
	const totalNetto = r2(v.kotor + v.biayaImpor - v.potongan - v.potonganUM + totalPPN);
	const totalKotorRp = r2((v.kotor + v.biayaImpor) * rate);
	const totalPotonganRp = r2(v.potongan * rate);
	const totalDPPRp = r2(totalKotorRp - totalPotonganRp);
	const totalPPNRp = rp ? totalPPN : 0;
	return {
		currRate: rate,
		totalPPN,
		totalNetto,
		totalKotorRp,
		totalPotonganRp,
		totalDPPRp,
		currRatePPN: rp ? 1 : 0,
		totalPPNRp,
		totalNettoRp: rp ? r2(totalDPPRp + totalPPNRp) : r2(totalNetto * rate)
	};
}
