/**
 * AR Penjualan / Retur Penjualan and AP Pembelian / Retur Pembelian (COT AR01, AR02, AP01, AP02:
 * tAR_Penjualan, tAR_ReturPenjualan, tAP_Pembelian, tAP_ReturPembelian). Each document is one
 * `dbo.ARAP` row for a customer (AR) or supplier (AP) account in `dbo.mAccount`: DPP + PPN =
 * Tagihan. A draft is StatusApproved 0; "Approved" sets it to 1 and the row moves to History.
 * The two retur kinds store DPP and PPN as negative amounts.
 */
export type ArapKind = 'ar-penjualan' | 'ar-retur' | 'ap-pembelian' | 'ap-retur';
export type ArapTab = 'draft' | 'history';

export interface ArapKindMeta {
	title: string;
	path: string;
	accountTipe: 'AR' | 'AP';
	tipeDokumen: string;
	/** Retur: DPP and PPN are kept as abs(x) × -1. */
	negative: boolean;
	party: 'Customer' | 'Supplier';
	noBuktiLabel: string;
}

export const ARAP_KIND: Record<ArapKind, ArapKindMeta> = {
	'ar-penjualan': {
		title: 'Penjualan',
		path: '/ar/penjualan',
		accountTipe: 'AR',
		tipeDokumen: 'PENJUALAN',
		negative: false,
		party: 'Customer',
		noBuktiLabel: 'No Bukti#'
	},
	'ar-retur': {
		title: 'Retur Penjualan',
		path: '/ar/retur',
		accountTipe: 'AR',
		tipeDokumen: 'RETUR PENJUALAN',
		negative: true,
		party: 'Customer',
		noBuktiLabel: 'No Bukti Retur#'
	},
	'ap-pembelian': {
		title: 'Pembelian',
		path: '/ap/pembelian',
		accountTipe: 'AP',
		tipeDokumen: 'PEMBELIAN',
		negative: false,
		party: 'Supplier',
		noBuktiLabel: 'No Bukti#'
	},
	'ap-retur': {
		title: 'Retur Pembelian',
		path: '/ap/retur',
		accountTipe: 'AP',
		tipeDokumen: 'RETUR PEMBELIAN',
		negative: true,
		party: 'Supplier',
		noBuktiLabel: 'No Bukti#'
	}
};

export interface Arap {
	/** ARAP (the row id). */
	id: string;
	/** yyyy-MM-dd */
	tanggal: string;
	noBukti: string;
	accountNo: string;
	accountName: string;
	dpp: number;
	ppn: number;
	tagihan: number;
	noPajak: string;
	keterangan: string;
}

export type ArapTotals = { dpp: number; ppn: number; tagihan: number };

/** dropdown_AR_Customer / dropdown_AP_Supplier: the member's active accounts of the kind. */
export interface ArapAccount extends Record<string, string> {
	accountNo: string;
	accountName: string;
	address: string;
	city: string;
}

/** The old Calculate rule: retur amounts are negative, Tagihan = DPP + PPN. */
export function computeArap(dpp: number, ppn: number, negative: boolean): { dpp: number; ppn: number; tagihan: number } {
	// `|| 0` so a zero stays 0, not -0.
	const d = negative ? -Math.abs(dpp) || 0 : dpp;
	const p = negative ? -Math.abs(ppn) || 0 : ppn;
	return { dpp: d, ppn: p, tagihan: Math.round((d + p) * 100) / 100 };
}
