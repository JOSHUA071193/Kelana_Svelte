/**
 * Master Supplier — `dbo.mSupplier` (COT Purchase111: mSupplierPurchase0 / mSupplierPurchase1).
 * Key: MemberID + SupplierID (typed by the user, upper case).
 */
export type Option = { value: string; label: string };

export interface Supplier {
	/** SupplierID — the row key. */
	id: string;
	namaSupplier: string;
	/** Alamat1. */
	alamat: string;
	/** Alamat2, labelled "Kota" in the old form. */
	kota: string;
	telpon: string;
	fax: string;
	email: string;
	/** 1 = PKP, 2 = NPKP. */
	flagNpwp: string;
	npwp: string;
	namaPimpinan: string;
	kreditLimit: number;
	pctPot: number;
	/** T = TUNAI, B = BANK. */
	paymentTipe: string;
	bank1: string;
	ac1: string;
	an1: string;
	bank2: string;
	ac2: string;
	an2: string;
	bank3: string;
	ac3: string;
	an3: string;
	topHari: number;
	/** Y = EKSPEDISI, N = -. */
	statusEkspedisi: string;
	hargaEkspedisiM3: number;
	hargaEkspedisiKg: number;
	hargaEkspedisiKoli: number;
	/** Y / N. */
	tanggunganEkspedisi: string;
	hargaVolume1: number;
	hargaVolume2: number;
	hargaCountainer1: number;
	hargaCountainer2: number;
	currId: string;
	prinsipalId: string;
	namaPrinsipal: string;
	aktif: boolean;
}

export interface SupplierLookups {
	prinsipal: Option[];
	currency: Option[];
}

export const STATUS_PAJAK: Option[] = [
	{ value: '1', label: 'PKP' },
	{ value: '2', label: 'NPKP' }
];

export const TIPE_PEMBAYARAN: Option[] = [
	{ value: 'T', label: 'TUNAI' },
	{ value: 'B', label: 'BANK' }
];

export const STATUS_EKSPEDISI: Option[] = [
	{ value: 'Y', label: 'EKSPEDISI' },
	{ value: 'N', label: '-' }
];

export const YA_TIDAK: Option[] = [
	{ value: 'Y', label: 'Ya' },
	{ value: 'N', label: 'Tidak' }
];
