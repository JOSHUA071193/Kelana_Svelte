/**
 * Stok Opname (COT Inventory241 / 242 / 243: tOpname10 / 20 / 30). One document in
 * `dbo.tStokOpname1` (lines in `dbo.tStokOpname2`) passes three pages, each with its own draft
 * and History tab, by StatusProses:
 *   generate  0 → 1  the form: header (date, divisi, prinsipal, warehouse), "Generate Form Stok
 *                    Opname" fills the prinsipal's products (sp_generate_stokopname1), "Proses
 *                    Approved Dokumen" numbers it <Initial>/yyMM/SOP/nnnn (sp_approved_stokopname1)
 *   entry     1 → 2  the counted stock per line, "Approved Dokumen Fisik" fixes the system stock
 *                    on the date, the difference and the price (sp_approved_stokopname2)
 *   proses    2 → 3  "Generate Saldo Akhir" recounts the system stock
 *                    (sp_generate_stokakhir_stokopname3); "Approved Proses Adjustment Stok" books
 *                    the differences as KSM ('54-OPNAME-') / KSP ('04-OPNAME+') stock documents
 *                    (sp_approved_stokopname3)
 * Every grid showed only the documents the user created.
 */

export type SoStage = 'generate' | 'entry' | 'proses';
export type SoTab = 'draft' | 'history';

export interface SoStageMeta {
	title: string;
	path: string;
	/** StatusProses of the draft tab; History is the next one. */
	status: number;
	/** The draft tab's label (the old tab captions). */
	draftTab: string;
}

export const SO_STAGE: Record<SoStage, SoStageMeta> = {
	generate: { title: 'Generate Form Stok Opname', path: '/inventory/stok-opname/generate', status: 0, draftTab: 'Form Stok Opname' },
	entry: { title: 'Entry Fisik Stok Opname', path: '/inventory/stok-opname/entry', status: 1, draftTab: 'Entry Fisik' },
	proses: { title: 'Proses Stok Opname & Adjustment', path: '/inventory/stok-opname/proses', status: 2, draftTab: 'Adjustment Stok Opname' }
};

export interface StokOpname {
	/** StokOpnameID1. */
	id: string;
	/** '-' until the form is approved, then the SOP number. */
	orderId: string;
	/** yyyy-MM-dd */
	tgl: string;
	orderReff: string;
	divisiId: string;
	namaDivisi: string;
	prinsipalId: string;
	namaPrinsipal: string;
	gudangId: string;
	namaGudang: string;
	keterangan: string;
	totalItem: number;
	totalOpname: number;
	totalFisik: number;
	totalSelisih: number;
}

export type SoTotals = { totalItem: number; totalOpname: number; totalFisik: number; totalSelisih: number };

/** tStokOpname2 as the tOpname12 / 22 / 32 grids showed it. */
export type SoLine = {
	/** StokOpnameID2. */
	id: string;
	produkId: string;
	namaProduk: string;
	satBesar: string;
	satKecil: string;
	isiBesar: number;
	hrgBesar: number;
	hrgKecil: number;
	qtyOpname: number;
	qtyFisik: number;
	qtySelisih: number;
};

export interface Option {
	value: string;
	label: string;
}

export interface SoLookups {
	/** ddw_mDivisi. */
	divisi: Option[];
	/** ddw_mPrinsipal. */
	prinsipal: Option[];
	/** ddw_gudang_bj. */
	gudang: Option[];
}
