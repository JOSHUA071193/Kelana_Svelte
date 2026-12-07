/**
 * Surat Jalan (COT Inventory25: tSJ0 → tSJ1/tSJ2 and their _TerimaFull, _Batal, _Sebagian
 * variants). A delivery note is a `dbo.tSJ1` row with its items in `dbo.tSJ2`. The tabs are the
 * old page's four: every SJ dated in the range (sp_retrieve_sj1), and those whose StatusKembali is
 * F (Terima Full), B (Batal) or S (Terima Sebagian), by the date that status was set (DateDelete;
 * sp_retrieve_sj1_full / _batal / _sebagian). The range is the user's TglStart / TglEnd.
 */

export type SjTab = 'sj' | 'full' | 'batal' | 'sebagian';

export const SJ_TABS: { id: SjTab; label: string }[] = [
	{ id: 'sj', label: 'Surat Jalan' },
	{ id: 'full', label: 'Terima Full' },
	{ id: 'batal', label: 'Batal' },
	{ id: 'sebagian', label: 'Terima Sebagian' }
];

export interface SuratJalan {
	/** SJID1. */
	id: string;
	orderId: string;
	/** yyyy-MM-dd */
	tgl: string;
	orderReff: string;
	customerId: string;
	customerName: string;
	namaSalesman: string;
	keterangan: string;
	ekspedisiId: string;
	namaEkspedisi: string;
	alamat: string;
	cp1: string;
	noHp: string;
	/** 'SJ' or 'RT' (a return), on the status tabs. */
	statusDokumen: string;
	totalItem: number;
	/** Negative for a return on the status tabs, as the old procedures did. */
	totalQty: number;
	statusByPass: boolean;
}

export type SjTotals = { totalItem: number; totalQty: number };

export interface SjLine {
	/** SJID2. */
	id: string;
	stokId: string;
	namaProduk: string;
	namaPrinsipal: string;
	namaGudang: string;
	qty: number;
}

export interface Ekspedisi {
	id: string;
	nama: string;
}
