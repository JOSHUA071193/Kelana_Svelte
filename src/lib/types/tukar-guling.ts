/**
 * Tukar Guling (COT Inventory28 / Inventory29: tKSM_TG0 → tKSM_TGK1 / tKSP_TGM1, their tKSM2 /
 * tKSP2 items and the _History grids). An exchange is a stock correction in `dbo.tStok1` /
 * `dbo.tStok2`:
 *   keluar  '53-KOREKSI' / 'KSM-TGK' — goods out of a warehouse to a customer (TipeTrans '-')
 *   masuk   '03-KOREKSI' / 'KSP-TGM' — goods back in from a customer (TipeTrans '+')
 * Drafts (StatusProses 0) are editable; "Approved Dokumen" (sp_Approved_KSM_TGK /
 * sp_Approved_KSP_TGM) numbers them <Initial>/yyMM/TGK|TGM/nnnn and moves them to History, where
 * the form (rpt_inv_form_TukarGulingKeluar / _Masuk, "SURAT JALAN OUT / IN") is printed.
 */

export type TgKind = 'keluar' | 'masuk';
export type TgTab = 'draft' | 'history';

export const TG_KIND: Record<TgKind, { title: string; path: string; prefix: string; sj: string }> = {
	keluar: { title: 'Tukar Guling Keluar', path: '/inventory/tukar-guling-keluar', prefix: 'TGK', sj: 'SURAT JALAN OUT' },
	masuk: { title: 'Tukar Guling Masuk', path: '/inventory/tukar-guling-masuk', prefix: 'TGM', sj: 'SURAT JALAN IN' }
};

export interface TukarGuling {
	/** StokID1. */
	id: string;
	/** '-' until approved, then the TGK / TGM number. */
	orderId: string;
	/** yyyy-MM-dd */
	tgl: string;
	orderReff: string;
	divisiId: string;
	namaDivisi: string;
	customerId: string;
	customerName: string;
	/** Keluar: the copy of the customer's address / contact made on the form. */
	alamat: string;
	cp1: string;
	noHp: string;
	/** The warehouse the goods leave (keluar) or enter (masuk). */
	gudangId: string;
	namaGudang: string;
	ekspedisiId: string;
	namaEkspedisi: string;
	keterangan: string;
	/** DateDelete, "yyyy-MM-dd HH:mm", once approved. */
	tglProses: string;
	totalItem: number;
	totalQty: number;
}

export type TgTotals = { totalItem: number; totalQty: number };

export interface TgLine {
	/** StokID2. */
	id: string;
	produkId: string;
	namaProduk: string;
	satKecil: string;
	qty: number;
}

export interface Option {
	value: string;
	label: string;
}

export interface TgLookups {
	/** ddw_gudang_bj: the member's active finished-goods warehouses. */
	gudang: Option[];
	/** ddw_mDivisi. */
	divisi: Option[];
	/** ddw_mEkspedisi (keluar only). */
	ekspedisi: Option[];
}

/** ddw_mCustomer (a type alias, so it fits the lookup picker's rows). */
export type TgCustomer = {
	customerId: string;
	customerName: string;
	alamat: string;
	kontak: string;
	phone: string;
};

/** ddw_mProduk_by_Divisi, with the stock left in the draft's warehouse (the old Stok Akhir). */
export interface TgProduk {
	idProduk: string;
	produkId: string;
	namaProduk: string;
	satKecil: string;
	stokAkhir: number;
}

/** sp_rpt_inv_form_TukarGulingKeluar / _Masuk for one approved exchange. */
export interface TgCetak {
	orderId: string;
	orderReff: string;
	customerName: string;
	alamat: string;
	kontak: string;
	phone: string;
	namaEkspedisi: string;
	keterangan: string;
	lines: { produkId: string; namaProduk: string; qty: number }[];
}
