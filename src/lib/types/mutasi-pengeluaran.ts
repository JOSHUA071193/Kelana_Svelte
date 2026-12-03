/**
 * Mutasi Pengeluaran (COT Inventory21: tMutasiOut0 → tMutasiOut1 / tMutasiOut2 and
 * tMutasiOut1_History / tMutasiOut11_History). A transfer out of a warehouse is a `dbo.tStok1`
 * row of JenisDokumen '52-MUTASI' with its items in `dbo.tStok2` (TipeTrans '-', from the source
 * warehouse). The first tab is the drafts (StatusProses 0), editable; "Proses Approved Dokumen"
 * (sp_Approved_MutasiOut) numbers it <Initial>/yyMM/TRK/nnnn and books the matching receipt
 * '02-Mutasi' <Initial>/yyMM/TRM/nnnn into the destination warehouse. History is the processed
 * ones, where a loan (M-PJM) gets its courier and its Surat Jalan Pinjaman, and a plain transfer
 * (M-BRG) its Mutasi Antar Gudang form.
 */

export type MutasiTab = 'mutasi' | 'history';

export type JenisMutasi = 'M-BRG' | 'M-PJM';

export const JENIS_MUTASI: { value: JenisMutasi; label: string }[] = [
	{ value: 'M-BRG', label: 'Mutasi Barang' },
	{ value: 'M-PJM', label: 'Mutasi Pinjaman' }
];

export const jenisMutasiLabel = (v: string) => JENIS_MUTASI.find((o) => o.value === v)?.label ?? v;

export interface Mutasi {
	/** StokID1. */
	id: string;
	/** '-' until processed, then the TRK number. */
	orderId: string;
	/** The receipt's TRM number once processed (tStok1.StatusOrder). */
	noTerima: string;
	/** yyyy-MM-dd */
	tgl: string;
	jenisTransaksi: string;
	orderReff: string;
	divisiId: string;
	namaDivisi: string;
	customerId: string;
	customerName: string;
	alamat: string;
	cp1: string;
	noHp: string;
	gudangAsal: string;
	namaGudangAsal: string;
	gudangTujuan: string;
	namaGudangTujuan: string;
	keterangan: string;
	ekspedisiId: string;
	namaEkspedisi: string;
	/** DateDelete, "yyyy-MM-dd HH:mm", once processed. */
	tglProses: string;
	totalItem: number;
	totalQty: number;
}

export type MutasiTotals = { totalItem: number; totalQty: number };

export interface MutasiLine {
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

export interface MutasiLookups {
	/** ddw_gudang_bj: the member's active finished-goods warehouses. */
	gudang: Option[];
}

/** ddw_mCustomer, for a loan's recipient (its address and contact are copied onto the transfer). */
export type MutasiCustomer = {
	customerId: string;
	customerName: string;
	alamat: string;
	kontak: string;
	phone: string;
};

/** ddw_mProduk_by_Divisi, with the stock left in the source warehouse (the old form's Stok Akhir). */
export interface MutasiProduk {
	idProduk: string;
	produkId: string;
	namaProduk: string;
	satKecil: string;
	stokAkhir: number;
}

export interface MutasiCetakLine {
	produkId: string;
	namaProduk: string;
	qty: number;
}

/** sp_rpt_inv_form_MutasiInOut / sp_rpt_inv_CetakSJ_Pinjaman for one processed transfer. */
export interface MutasiCetak {
	orderId: string;
	tgl: string;
	keterangan: string;
	namaGudangAsal: string;
	namaGudangTujuan: string;
	customerName: string;
	alamat: string;
	cp1: string;
	noHp: string;
	namaEkspedisi: string;
	lines: MutasiCetakLine[];
}
