/**
 * Bank / Kas master — a row of `dbo.view_Bank` or `dbo.view_Kas`: one account of the chart of
 * accounts (`mGL_acc`).
 */
export interface KasBankItem {
	/** `AccountID`, e.g. `10-100-30-01`. */
	id: string;
	/** `NamaPerkiraan` (= `mGL_acc.AccountDescription`), e.g. `BCA 658.098.9100`. */
	name: string;
}

/** COA tab — an account of the chart of accounts (`mGL_acc`, active or not) with its category. */
export interface CoaItem {
	/** `AccountID` — Perkiraan ID#, e.g. `10-100-10-01`. */
	id: string;
	/** `AccountDescription` — Nama Perkiraan. */
	name: string;
	/** `TipeCode`, e.g. `NERACA`. */
	tipe: string;
	/** `FinCatCode`. */
	kategoriId: string;
	/** `mGL_cate.FinCatDes` — Nama Kategori. */
	kategori: string;
	/** `ParentCode` — Link ID#, the parent account (`-` at the top level). */
	parentId: string;
	/** `DetailYN` — a postable detail account rather than a heading. */
	detail: boolean;
	/** `DK`, spelled out: `DEBET` / `KREDIT`. */
	dk: string;
	/** `StatusAktif`. */
	active: boolean;
}

/** Edit form payload for a COA account. `AccountID` is the key and is not editable. */
export interface CoaWrite {
	name: string;
	kategoriId: string;
	/** Empty = top level (stored as `-`). */
	parentId: string;
	tipe: 'NERACA' | 'LABA RUGI';
	dk: 'DEBET' | 'KREDIT';
	detail: boolean;
	active: boolean;
}

/** Choices for the COA edit form. A kategori carries its Tipe and D/K to suggest them. */
export interface CoaFormOptions {
	kategori: { value: string; label: string; tipe: 'NERACA' | 'LABA RUGI'; dk: 'DEBET' | 'KREDIT' }[];
	/** Heading accounts (`DetailYN = 0`) that can be a Link ID#. */
	parents: { value: string; label: string }[];
}

/** Kategori tab — a category of the chart of accounts (`mGL_cate`). */
export interface CoaKategoriItem {
	/** `FinCatCode` — Kategori ID#, e.g. `10-100-10`. */
	id: string;
	/** `FinCatDes` — Keterangan. */
	name: string;
	/** `TipeCode`, e.g. `NERACA`. */
	tipe: string;
	/** `DK`, spelled out: `DEBET` / `KREDIT`. */
	dk: string;
	/** "Detail ?" in the old program — stored in `StatusHeader`, the table's only flag. */
	detail: boolean;
}

/** Edit form payload for a Kategori. `FinCatCode` is the key and is not editable. */
export interface CoaKategoriWrite {
	name: string;
	/** `NERACA` or `LABA RUGI` — the spelling the accounts (`mGL_acc.TipeCode`) use. */
	tipe: 'NERACA' | 'LABA RUGI';
	dk: 'DEBET' | 'KREDIT';
	detail: boolean;
}

// --- GL Design Report (mGL_report / mGL_report_detail) ------------------------------------

/**
 * Line kinds (`mGL_report_detail.TRD123`), as `sp_rpt_GL_Neraca` / `sp_rpt_GL_RugiLaba` read them.
 * `' '` isn't one of theirs: a handful of legacy spacer lines carry it, and it is kept as-is.
 */
export const GL_LINE_KINDS = [
	{ value: 'B', label: 'Blank' },
	{ value: 'R', label: 'Rekapan' },
	{ value: 'D', label: 'Detail' },
	{ value: '1', label: 'Total-1' },
	{ value: '2', label: 'Total-2' },
	{ value: '3', label: 'Total-3' },
	{ value: '4', label: 'Total-4' }
] as const;

/** What a line does to running totals 1–4 (`T1`..`T4`). */
export const GL_TOTAL_ACTIONS = [
	{ value: ' ', label: 'Blank' },
	{ value: '0', label: 'Reset Total' },
	{ value: '+', label: '+ Total' },
	{ value: '-', label: '- Total' }
] as const;

/** Report kinds (`mGL_report.ReportType`), the spelling the report procedures look for. */
export const GL_REPORT_TYPES = ['NERACA', 'RUGI LABA'] as const;

/** A report template — a row of `mGL_report`. */
export interface GlReportItem {
	/** `UrutID1`. */
	id: string;
	/** `ReportType` — Jenis Report: `NERACA` / `RUGI LABA`. */
	type: string;
	/** `ReportDesc` — Nama Report Template. */
	name: string;
	/** How many lines it has. */
	lineCount: number;
}

export interface GlReportWrite {
	type: (typeof GL_REPORT_TYPES)[number];
	name: string;
}

/** One line of a report template — a row of `mGL_report_detail`. */
export interface GlReportLineItem {
	/** `UrutID2`. */
	id: string;
	/** `UrutID1`. */
	reportId: string;
	/** `ReportLine` — LineID#, the order lines print in. */
	line: number;
	/** `AccountCode` — Account ID# (a COA prefix; empty on blank/total lines). */
	accountCode: string;
	keterangan: string;
	/** `Keterangan2` — "Lain-Lain". */
	keterangan2: string;
	/** `TRD123` — see `GL_LINE_KINDS`. */
	kind: string;
	t1: string;
	t2: string;
	t3: string;
	t4: string;
	/** `ReportRow` — Row ?. */
	row: number;
	/** `ReportSpace` — Space ? (indent). */
	space: number;
	/** `FlagOmzet`. */
	omzet: boolean;
	/** `FlagGP` — Gross Profit ?. */
	grossProfit: boolean;
}

export type GlReportLineWrite = Omit<GlReportLineItem, 'id' | 'reportId'>;

// --- Akuisisi Hutang ----------------------------------------------------------------------

/**
 * Pembelian by Supplier — one row of `sp_proses_akuisisi_fakturpembelian`: a supplier with the
 * total of its received purchases (BPB, returns netted in) not yet acquired as payables.
 */
export interface AkuisisiSupplierItem {
	/** `SupplierID`. */
	id: string;
	/** `NamaSupplier`. */
	name: string;
	/** `xTotalPembelian`. */
	total: number;
}

/** One purchase document (BPB / return) of a supplier still waiting to become a payable. */
export interface AkuisisiBpbItem {
	/** `inv_Stok1.StokID1`. */
	stokId: string;
	/** `14-Oct-2021`. */
	tanggal: string;
	/** `StatusLink`, e.g. `11.PEMBELIAN RUTIN`. */
	jenisTransaksi: string;
	/** `BuktiID` — Bukti LBM#. */
	buktiId: string;
	reffBukti: string;
	keterangan: string;
	/** Sum of `QtyInvoice * HargaBeli`; negative for a return. */
	total: number;
	/** In someone's selection (`tAP_Detail_Temporary`). */
	selected: boolean;
	/** Whose selection it's in — `''` when not selected. A row can be in one selection only. */
	selectedBy: string;
}

/** One goods line of a purchase document (`inv_Stok2`) — the document form's Detail Pembelian. */
export interface AkuisisiBpbLine {
	/** `StokID2`. */
	id: string;
	produkId: string;
	namaBarang: string;
	namaKomoditi: string;
	namaSatuan: string;
	/** `Qty` — Qty Terima. */
	qtyTerima: number;
	berat: number;
	qtyPo: number;
	qtyInvoice: number;
	hargaBeli: number;
	/** `QtyInvoice * HargaBeli`. */
	total: number;
}

/** Pembelian by BPB — one received purchase document (BPB / return) not yet a payable. */
export interface AkuisisiBpbListItem {
	/** `inv_Stok1.StokID1`. */
	stokId: string;
	/** `BuktiID` — No BPB. */
	noBpb: string;
	/** `StatusLink` — Tipe, e.g. `11.PEMBELIAN RUTIN`. */
	tipe: string;
	/** `14-Oct-2021`. */
	tanggal: string;
	/** ISO date, for sorting by date rather than by the display text. */
	tanggalSort: string;
	supplierId: string;
	namaSupplier: string;
	reffBukti: string;
	/** `tPO1.BuktiID` of the PO it was received against. */
	noPo: string;
	keterangan: string;
}

/**
 * Akuisisi Pembelian (Approved) — one document (BPB) of a payable (`tAP` + `tAP_Detail`) that no
 * payment (`GL_JournalBayarAP`) has settled yet. A payable with several documents is several rows.
 */
export interface AkuisisiApprovedItem {
	/** `APID-StokID1` — unique per row. */
	key: string;
	/** `tAP.APID` — what Un-Approve acts on (the whole payable). */
	apId: string;
	noFaktur: string;
	/** `TglFaktur`, `01-Oct-2021`. */
	tanggal: string;
	tanggalSort: string;
	/** `TglJthTempo`. */
	jatuhTempo: string;
	jatuhTempoSort: string;
	/** `inv_Stok1.BuktiID`. */
	noBpb: string;
	supplierId: string;
	namaSupplier: string;
	totalTagihan: number;
	/** How many documents (rows) the payable has — Un-Approve removes them all. */
	bpbCount: number;
}

// --- Transaksi Kas & Bank -----------------------------------------------------------------

/** Penerimaan Kas's two kinds (`GL_Journal1.TipeTransaksi`), spelled as the posting SP reads them. */
export const PENERIMAAN_KAS_TIPE = ['3.Penerimaan Piutang', '3.Penerimaan Lain-Lain'] as const;
/** Penerimaan Bank is the same screen over `ModulID = 'BANK'`, its types numbered 6. */
export const PENERIMAAN_BANK_TIPE = ['6.Penerimaan Piutang', '6.Penerimaan Lain-Lain'] as const;
export type PenerimaanKasTipe = (typeof PENERIMAAN_KAS_TIPE)[number] | (typeof PENERIMAAN_BANK_TIPE)[number];

/** A Penerimaan Piutang, in Kas (3.) or Bank (6.). */
export const isPenerimaanPiutang = (tipe: string) => tipe === '3.Penerimaan Piutang' || tipe === '6.Penerimaan Piutang';
/** A Penerimaan Lain-Lain, in Kas (3.) or Bank (6.). */
export const isPenerimaanLainLain = (tipe: string) => tipe === '3.Penerimaan Lain-Lain' || tipe === '6.Penerimaan Lain-Lain';
/** Which book a Penerimaan type belongs to: numbered 6 is Bank, 3 is Kas. */
export const penerimaanModul = (tipe: string): 'KAS' | 'BANK' => (tipe.startsWith('6') ? 'BANK' : 'KAS');

/** Penerimaan Kas — one unposted cash receipt (`GL_Journal1`, ModulID `KAS`, TipeTransaksi `3.…`). */
export interface PenerimaanKasItem {
	/** `UrutID1`. */
	id: string;
	tipe: string;
	/** `31-Oct-2026`. */
	tanggal: string;
	/** `YYYY-MM-DD` — for sorting and the edit form. */
	tanggalIso: string;
	/** `AccountID` — Kas ID#. */
	accountId: string;
	/** `View_Kas.NamaPerkiraan` — Nama Kas. */
	namaKas: string;
	/** `CustID` — Terima Customer ID# (`0` for Penerimaan Lain-Lain). */
	custId: string;
	/** `mCustomer.NamaCustomer` — Diterima Oleh. */
	namaCustomer: string;
	/** `Debet` — Sebesar Nominal Rp. */
	nominal: number;
	keterangan: string;
	/** `xKontrol = 0`: the receipt equals its invoices (Faktur Piutang) plus its other lines (Lain-Lain). */
	balance: boolean;
	userId: string;
}

/** Pengeluaran Kas — one unposted cash payment (`GL_Journal1`, ModulID `KAS`, TipeTransaksi `4.…`). */
export interface PengeluaranKasItem {
	/** `UrutID1`. */
	id: string;
	/** `4.Pembayaran Hutang` / `4.Pembayaran Biaya`. */
	tipe: string;
	/** `13-Oct-2026`. */
	tanggal: string;
	/** `YYYY-MM-DD` — for sorting. */
	tanggalIso: string;
	/** `AccountID` — Kas ID#. */
	accountId: string;
	/** `View_Kas.NamaPerkiraan` — Nama Kas. */
	namaKas: string;
	/** `SupplierID` (`0` for a Pembayaran Biaya). */
	supplierId: string;
	/** `mSupplier.NamaSupplier` — "Diterima Oleh" on the old grid. */
	namaSupplier: string;
	/** `Kredit` — Sebesar Nominal Rp.: money out of the kas account. */
	nominal: number;
	keterangan: string;
	/** `xKontrol = 0`: the payment equals its invoices plus its other lines. */
	balance: boolean;
	userId: string;
}

/**
 * Pengeluaran Kas's two kinds (`GL_Journal1.TipeTransaksi`). The second reads "4.Pembayaran
 * Lain-Lain" on the old form but is stored as `4.Pembayaran Biaya` — the value every report and
 * all 1,561 existing rows use (`sp_rpt_pengeluarankas_lainlain` filters on exactly that).
 */
export const PENGELUARAN_KAS_TIPE = [
	{ value: '4.Pembayaran Hutang', label: '4.Pembayaran Hutang' },
	{ value: '4.Pembayaran Biaya', label: '4.Pembayaran Lain-Lain' }
] as const;
/** Pengeluaran Bank is the same screen over `ModulID = 'BANK'`, its types numbered 5. */
export const PENGELUARAN_BANK_TIPE = [
	{ value: '5.Pembayaran Hutang', label: '5.Pembayaran Hutang' },
	{ value: '5.Pembayaran Biaya', label: '5.Pembayaran Lain-Lain' }
] as const;
export type PengeluaranKasTipe =
	| (typeof PENGELUARAN_KAS_TIPE)[number]['value']
	| (typeof PENGELUARAN_BANK_TIPE)[number]['value'];

/** A Pembayaran Hutang (pays supplier invoices), in Kas (4.) or Bank (5.). */
export const isPembayaranHutang = (tipe: string) => tipe === '4.Pembayaran Hutang' || tipe === '5.Pembayaran Hutang';
/** A Pembayaran Biaya / Lain-Lain (no supplier), in Kas (4.) or Bank (5.). */
export const isPembayaranBiaya = (tipe: string) => tipe === '4.Pembayaran Biaya' || tipe === '5.Pembayaran Biaya';
/** Which book a Pengeluaran type belongs to: numbered 5 is Bank, 4 is Kas. */
export const pengeluaranModul = (tipe: string): 'KAS' | 'BANK' => (tipe.startsWith('5') ? 'BANK' : 'KAS');

/** New Pengeluaran Kas. Edit changes only Tanggal, Nominal and Keterangan. */
export interface PengeluaranKasWrite {
	tipe: PengeluaranKasTipe;
	/** `YYYY-MM-DD`. */
	tanggal: string;
	accountId: string;
	/** `''` for Pembayaran Lain-Lain (stored as 0). */
	supplierId: string;
	nominal: number;
	keterangan: string;
}

/** Edit form, tab Faktur Hutang Dagang — one supplier invoice this payment settles (`GL_JournalBayarAP`). */
export interface PengeluaranKasFaktur {
	/** `UrutID3`. */
	id: string;
	/** `APID` — Faktur ID#. */
	apId: string;
	/** `tAP.NoFaktur` — AP No Faktur. */
	noFaktur: string;
	tglFaktur: string;
	tglJatuhTempo: string;
	nilaiFaktur: number;
	nilaiBayar: number;
}

/** `sp_dropdown_sisa_tap_by_supplier`: an invoice of the supplier with something left to pay. */
export interface PengeluaranKasFakturOption extends Record<string, string> {
	apId: string;
	noFaktur: string;
	tglFaktur: string;
	jatuhTempo: string;
	/** `xSisaFaktur`, formatted. */
	sisaText: string;
	/** `xSisaFaktur` — what is still unpaid, net of every other payment (posted or not). */
	sisa: string;
}

/** New Penerimaan Kas. Edit changes only Tanggal, Nominal and Keterangan. */
export interface PenerimaanKasWrite {
	tipe: PenerimaanKasTipe;
	/** `YYYY-MM-DD`. */
	tanggal: string;
	accountId: string;
	/** `''` for Penerimaan Lain-Lain. */
	custId: string;
	nominal: number;
	keterangan: string;
}

/** Edit form, tab Faktur Piutang Dagang — one invoice this receipt pays (`GL_JournalBayarAR`). */
export interface PenerimaanKasFaktur {
	/** `UrutID3`. */
	id: string;
	/** `ARID` — Faktur ID#. */
	arId: string;
	/** `tAR.NoFaktur` — AR No Faktur. */
	noFaktur: string;
	tglFaktur: string;
	noKwitansi: string;
	tglKwitansi: string;
	nilaiFaktur: number;
	nilaiBayar: number;
}

/**
 * Faktur ID# choice in the new Faktur Piutang form — one row of
 * `sp_dropdown_sisa_tar_by_customer`: an invoice of the customer with something left to pay.
 * All text, for the lookup window; `sisa` is the raw number.
 */
export interface PenerimaanKasFakturOption extends Record<string, string> {
	arId: string;
	noFaktur: string;
	tglFaktur: string;
	/** `sd_Sales_Kwitansi1.BuktiID`, when the invoice is on a kwitansi. */
	kwitansi: string;
	jatuhTempo: string;
	/** `xSisaFaktur`, formatted. */
	sisaText: string;
	/** `xSisaFaktur` — what is still unpaid, net of every other payment (posted or not). */
	sisa: string;
}

/** Edit form, tab Lain-Lain — one other journal line of the receipt (`GL_Journal2`). */
export interface PenerimaanKasLainLain {
	/** `UrutID2`. */
	id: string;
	accountId: string;
	/** `mGL_acc.AccountDescription`. */
	namaPerkiraan: string;
	debet: number;
	kredit: number;
	keterangan: string;
	/** `31-Oct-2026` — the day the line was entered, as the old program stores it. */
	tanggal: string;
	userId: string;
}

/** New / edited Lain-Lain line: one side only, the other 0. */
export interface PenerimaanKasLainLainWrite {
	accountId: string;
	debet: number;
	kredit: number;
	keterangan: string;
}

/** Perkiraan ID# choices — active detail accounts. Text only, for the lookup window. */
export interface CoaPickOption extends Record<string, string> {
	id: string;
	name: string;
	kategori: string;
}

// --- Akuisisi Piutang -----------------------------------------------------------------------

/**
 * Akuisisi Faktur Penjualan — an approved B2B sale (`sd_Sales1`) not yet turned into a
 * receivable (no `tAR` row, `StatusProses = 0`).
 */
export interface AkuisisiFakturPenjualanItem {
	/** `SalesID1`. */
	id: string;
	/** `TanggalSales`, `16-Oct-2026`. */
	tanggal: string;
	tanggalIso: string;
	tipe: string;
	/** `BuktiID` — No Faktur. */
	noFaktur: string;
	reffBukti: string;
	/** `sd_SJ_Draft1.BuktiID` — No Surat Jalan. */
	noSj: string;
	custId: string;
	namaCustomer: string;
	namaChannel: string;
	topDays: number;
	reffPembayaran: string;
	namaPenerima: string;
	alamatPenerima: string;
	kodePosPenerima: string;
	telp: string;
	email: string;
	subTotal: number;
	ongkir: number;
	diskon: number;
	biaya: number;
	kodeUnik: number;
	total: number;
	linkSjId: string;
	linkSoId: string;
}

/**
 * Akuisisi Piutang › History — one sale already taken as a receivable (`tAR`) that no receipt
 * has paid yet.
 */
export interface AkuisisiHistoryItem {
	/** `SalesID1`. */
	id: string;
	/** `TanggalSales`, `01-Oct-2021`. */
	tanggal: string;
	tanggalIso: string;
	tipe: string;
	/** `BuktiID` — Bukti#. */
	noFaktur: string;
	/** `sd_SJ_Draft1.BuktiID` — Bukti SJ#. */
	noSj: string;
	/** For channel 9959 the PO number, else `ReffBuktiID`. */
	reffBukti: string;
	custId: string;
	namaCustomer: string;
	namaChannel: string;
	/** `tAR.UserID` — who approved it. */
	userApproved: string;
	/** `tAR.UserCreated`, `19-Oct-2021` — when. */
	approvedDate: string;
	approvedIso: string;
	subTotal: number;
	ongkir: number;
	diskon: number;
	biaya: number;
	kodeUnik: number;
	total: number;
}

/** Akuisisi Piutang › Summary User Approve — how many receivables one user approved on one day (`tAR`). */
export interface AkuisisiSummaryItem {
	/** `UserID|YYYY-MM-DD` — unique per row. */
	id: string;
	userId: string;
	/** `TglFaktur`, `16-Oct-2026`. */
	tanggal: string;
	tanggalIso: string;
	/** `COUNT(ARID)` — Jumlah Approved. */
	jumlah: number;
}

/**
 * Akuisisi Piutang › History › Print 2 — one sale of the last six months with a receivable and no
 * receipt yet, in the user's own pick list (`Report_Print_Invoice2`: `Pilih` is the tick).
 */
export interface AkuisisiPrint2Item {
	/** `SalesID1`. */
	id: string;
	tanggal: string;
	tanggalIso: string;
	tipe: string;
	noFaktur: string;
	noSj: string;
	reffBukti: string;
	namaChannel: string;
	namaCustomer: string;
	namaPenerima: string;
	subTotal: number;
	ongkir: number;
	kodeUnik: number;
	diskon: number;
	biaya: number;
	total: number;
	/** The pick: ticked rows are what Print prints. */
	pilih: boolean;
}

/** One invoice for the Form Invoice print (`sp_rpt_form_invoice` / `sp_rpt_form_invoice2`), with its goods lines. */
export interface FormInvoice {
	salesId: string;
	tanggal: string;
	tipe: string;
	noInvoice: string;
	noPo: string;
	noSj: string;
	namaPenerima: string;
	alamatPenerima: string;
	/** `a.NamaPenerima` — the recipient's name as typed on the sale (shown under the address block). */
	penerima: string;
	subTotal: number;
	ongkir: number;
	diskonTambahan: number;
	biaya: number;
	kodeUnik: number;
	total: number;
	terbilang: string;
	lines: { namaBarang: string; satuan: string; qty: number; hargaJual: number; diskon: number }[];
}

export interface FormInvoiceReport {
	invoices: FormInvoice[];
	/** Who printed it. */
	user: string;
}

/** Edit form, Detail Sales — one goods line of the sale (`sd_Sales2`). */
export interface AkuisisiFakturPenjualanLine {
	/** `SalesID2`. */
	id: string;
	produkId: string;
	namaBarang: string;
	/** `view_mInventory.ExternalName` — Nama Barang (External). */
	externalName: string;
	namaSatuan: string;
	qty: number;
	hargaJual: number;
	diskon: number;
	/** `Qty * HargaJual - Diskon`. */
	total: number;
}

/**
 * What the edit form changes on `sd_Sales1`. `Total` isn't sent: the table's trigger
 * (`trig_update_Total_Faktur`) works it out on every update as
 * SubTotal + Ongkir + KodeUnik − Diskon − Biaya.
 */
export interface FakturPenjualanWrite {
	topDays: number;
	ongkir: number;
	kodeUnik: number;
	diskon: number;
	/** `Biaya` — "Potongan Lain" on the form. */
	biaya: number;
}

/**
 * Form Penerimaan Piutang — what `sp_rpt_penerimaankas_terimapiutang` returns for one receipt,
 * sorted into its three parts (the SP unions them into one result set).
 */
export interface PenerimaanPiutangReport {
	/** Kas or Bank — the two forms are the same template over their own SP. */
	modul: 'KAS' | 'BANK';
	/** The receipt itself (`GL_Journal1`). */
	header: {
		id: string;
		tanggal: string;
		accountId: string;
		namaKas: string;
		custId: string;
		namaCustomer: string;
		/** `Voucher` — empty until the receipt is posted. */
		voucher: string;
		/** `Debet` — the amount received. */
		nominal: number;
		/** `Kredit` (0 on a receipt). */
		kredit: number;
		keterangan: string;
	};
	/** Who printed it (the old report's `UserName` variable). */
	user: string;
	/** Invoices it pays (`GL_JournalBayarAR`). */
	faktur: { noFaktur: string; tglFaktur: string; nilaiFaktur: number; nilaiBayar: number }[];
	/** Its other lines (`GL_Journal2`). */
	lainLain: { accountId: string; namaAkun: string; keterangan: string; debet: number; kredit: number }[];
}

/**
 * Form Pembayaran Supplier (Purchase Payment) — what `sp_rpt_pengeluarankas_bayarsupplier`
 * returns for one Pembayaran Hutang, sorted into its three parts like the Penerimaan Piutang form.
 */
export interface PembayaranSupplierReport {
	/** Kas or Bank — the same form over the Bank twin of the SP. */
	modul: 'KAS' | 'BANK';
	/** The payment itself (`GL_Journal1`). */
	header: {
		id: string;
		tanggal: string;
		accountId: string;
		namaKas: string;
		supplierId: string;
		namaSupplier: string;
		/** `Voucher` — empty until the payment is posted. */
		voucher: string;
		/** `Debet` (0 on a payment). */
		debet: number;
		/** `Kredit` — the amount paid out. */
		nominal: number;
		keterangan: string;
	};
	/** Who printed it (the old report's `UserName` variable). */
	user: string;
	/** Pengeluaran Bank only: the supplier's default account, for the "Transfer ke Bank" box. */
	rekening?: { bank: string; atasNama: string; noRek: string };
	/** Invoices it pays (`GL_JournalBayarAP`). */
	faktur: { noFaktur: string; tglFaktur: string; nilaiFaktur: number; nilaiBayar: number }[];
	/** Its other lines (`GL_Journal2`). */
	lainLain: { accountId: string; namaAkun: string; keterangan: string; debet: number; kredit: number }[];
}

/**
 * Bukti Penerimaan Kas — what `sp_rpt_penerimaankas_lainlain` returns for one Penerimaan
 * Lain-Lain: the kas account's own line plus one line per other account, all in one table.
 */
export interface PenerimaanLainLainReport {
	modul: 'KAS' | 'BANK';
	header: {
		id: string;
		tanggal: string;
		/** `AccDetail` — the kas account the money went into. */
		kasAccountId: string;
		kasName: string;
		/** `NoVoucher` — empty until the receipt is posted. */
		voucher: string;
		/** `UserID` — who entered the receipt. */
		userId: string;
	};
	rows: { accountId: string; namaAkun: string; keterangan: string; debet: number; kredit: number }[];
}

// --- Nota Debet / Nota Kredit ---------------------------------------------------------------

/**
 * The two kinds of note, as `JenisDokumen` on a receivable (`tAR`) or payable (`tAP`) row:
 * `NOTA DEBET` and `NOTA KREDIT`.
 */
export type NotaJenis = 'DEBET' | 'KREDIT';

/** The two tabs of either screen: a note on a customer's receivable, or on a supplier's payable. */
export const NOTA_TABS = ['piutang', 'hutang'] as const;
export type NotaTab = (typeof NOTA_TABS)[number];

/** `?tab=` of a Nota page: anything but `hutang` is the first tab. */
export const parseNotaTab = (value: string | null): NotaTab => (value === 'hutang' ? 'hutang' : 'piutang');

/** Nota Debet / Nota Kredit › Piutang: an unposted note against a customer (`tAR`, FlagProses 0). */
export interface NotaPiutangItem {
	/** `ARID`. */
	id: string;
	custId: string;
	namaCustomer: string;
	noFaktur: string;
	/** Display text (13-Oct-2026) and ISO date for the edit form. */
	tanggal: string;
	tanggalIso: string;
	jatuhTempo: string;
	jatuhTempoIso: string;
	nilai: number;
	keterangan: string;
	accountId: string;
	namaPerkiraan: string;
	userId: string;
}

export interface NotaPiutangWrite {
	custId: string;
	tanggal: string;
	jatuhTempo: string;
	nilai: number;
	keterangan: string;
	accountId: string;
}

/** Nota Debet / Nota Kredit › Hutang: an unposted note against a supplier (`tAP`, FlagProses 0). */
export interface NotaHutangItem {
	/** `APID`. */
	id: string;
	supplierId: string;
	namaSupplier: string;
	noFaktur: string;
	tanggal: string;
	tanggalIso: string;
	jatuhTempo: string;
	jatuhTempoIso: string;
	nilai: number;
	keterangan: string;
	accountId: string;
	namaPerkiraan: string;
	userId: string;
}

export interface NotaHutangWrite {
	supplierId: string;
	noFaktur: string;
	tanggal: string;
	jatuhTempo: string;
	nilai: number;
	keterangan: string;
	accountId: string;
}

/** Kwitansi Penjualan — three tabs, picked by `?tab=`. */
export const KWITANSI_TABS = ['kwitansi', 'approved', 'detail'] as const;
export type KwitansiTab = (typeof KWITANSI_TABS)[number];
export const parseKwitansiTab = (value: string | null): KwitansiTab =>
	KWITANSI_TABS.find((t) => t === value) ?? 'kwitansi';

/** Kwitansi Penjualan › Kwitansi: an unprocessed receipt header (`sd_Sales_Kwitansi1`, StatusProses 0) with its invoice total. */
export interface KwitansiItem {
	/** `UrutID1`. */
	id: string;
	tanggal: string;
	tanggalIso: string;
	buktiId: string;
	custId: string;
	namaCustomer: string;
	topDays: number;
	tanggalTempo: string;
	total: number;
	keterangan: string;
	userName: string;
	created: string;
}

/** One invoice under a kwitansi (`sd_Sales_Kwitansi2`). */
export interface KwitansiFaktur {
	/** `UrutID2`. */
	id: string;
	/** `SalesID1` of the sale — what the Form Invoice is printed for. */
	salesId: string;
	tanggalFaktur: string;
	tanggalTempo: string;
	noFaktur: string;
	noSuratJalan: string;
	noPo: string;
	salesman: string;
	nilaiFaktur: number;
}

export interface KwitansiWrite {
	tanggal: string;
	custId: string;
	topDays: number;
	keterangan: string;
}

/** Entry Faktur: a customer's approved sales invoice not yet on any kwitansi. */
export interface KwitansiFakturOption {
	/** `SalesID1`. */
	id: string;
	tanggalFaktur: string;
	tanggalTempo: string;
	noFaktur: string;
	noSuratJalan: string;
	noPo: string;
	salesman: string;
	nilaiFaktur: number;
}

/** File Dokumen: a scanned document attached to a kwitansi (`sd_Sales_Kwitansi3`). */
export interface KwitansiFile {
	/** `UrutID3`. */
	id: string;
	namaFile: string;
	extensi: string;
	contentType: string;
	size: number;
	userCreate: string;
	created: string;
}

/** Form Kwitansi (Print Form): the receipt's header fields and its invoice lines, from `sp_rpt_form_kwitansi`. */
export interface KwitansiFormReport {
	noKwt: string;
	namaSite: string;
	alamat: string;
	kota: string;
	kodePosSite: string;
	/** "Kepada" (the tax payer / head office) and the customer's own name and address. */
	namaWajibPajak: string;
	namaCustomer: string;
	address: string;
	topDays: number;
	tanggal: string;
	tglTempo: string;
	keterangan: string;
	terbilang: string;
	namaBank: string;
	noRek: string;
	namaRek: string;
	total: number;
	lines: {
		noFaktur: string;
		noSj: string;
		noPo: string;
		tanggalFaktur: string;
		nilaiFaktur: number;
	}[];
}

/** Kwitansi Penjualan › Kwitansi Approved: an approved receipt (`StatusProses = 1`) with what is still unpaid on it. */
export interface KwitansiApprovedItem {
	/** `UrutID1`. */
	id: string;
	tanggal: string;
	tanggalIso: string;
	buktiId: string;
	custId: string;
	namaCustomer: string;
	namaSalesman: string;
	topDays: number;
	tanggalTempo: string;
	totalFaktur: number;
	totalBayar: number;
	sisa: number;
	keterangan: string;
	userName: string;
	created: string;
}

/** One invoice of an approved receipt, with what has been paid on it. */
export interface KwitansiApprovedFaktur extends KwitansiFaktur {
	nilaiBayar: number;
}

/** Kwitansi Penjualan › Details Kwitansi: one invoice line of a receipt, over a Periode (read only). */
export interface KwitansiDetailItem {
	/** `UrutID2`. */
	id: string;
	noKwitansi: string;
	tanggal: string;
	tanggalIso: string;
	topDays: number;
	tanggalTempo: string;
	tanggalFaktur: string;
	noFaktur: string;
	nilaiFaktur: number;
	userName: string;
	namaCustomer: string;
	namaGroup: string;
	salesman: string;
}

/** Jurnal Umum — two tabs, picked by `?tab=`: Daftar Journal - Entry and Daftar Journal - Posting. */
export const JURNAL_UMUM_TABS = ['entry', 'posting'] as const;
export type JurnalUmumTab = (typeof JURNAL_UMUM_TABS)[number];
export const parseJurnalUmumTab = (value: string | null): JurnalUmumTab =>
	JURNAL_UMUM_TABS.find((t) => t === value) ?? 'entry';

/** Jurnal Umum › Entry: an unposted manual journal — its first line (`GL_Journal1`, Line 1) with the control value. */
export interface JurnalUmumItem {
	/** `UrutID1`. */
	id: string;
	tanggal: string;
	tanggalIso: string;
	accountId: string;
	namaPerkiraan: string;
	debet: number;
	kredit: number;
	keterangan: string;
	/** `uf_kontrol_journal`: Debet − Kredit over every line; 0 means the journal balances. */
	nilaiKontrol: number;
	userId: string;
}

/** One further line of a journal (`GL_Journal2`, Line 2, 3, …). */
export interface JurnalUmumLine {
	/** `UrutID2`. */
	id: string;
	line: number;
	accountId: string;
	namaPerkiraan: string;
	debet: number;
	kredit: number;
	keterangan: string;
}

export interface JurnalUmumLineWrite {
	accountId: string;
	debet: number;
	kredit: number;
	keterangan: string;
}

export interface JurnalUmumWrite extends JurnalUmumLineWrite {
	tanggal: string;
}

/** Jurnal Umum › Daftar Journal - Posting: one line of a posted manual journal (`GL_Journal`), read only. */
export interface JurnalPostedItem {
	/** `UrutID`. */
	id: string;
	tanggal: string;
	tanggalIso: string;
	voucher: string;
	line: number;
	accountId: string;
	namaPerkiraan: string;
	debet: number;
	kredit: number;
	keterangan: string;
}

/** Form Journal Umum (Posting tab): one posted journal by its voucher, from `sp_rpt_form_jurnalumum`. */
export interface JurnalUmumFormReport {
	voucher: string;
	tanggal: string;
	lines: { accountId: string; namaPerkiraan: string; debet: number; kredit: number; keterangan: string }[];
	totalDebet: number;
	totalKredit: number;
}

/** Report › Journal: the posted journal lines of a date range, from `sp_rpt_GL_Journal`. */
export interface GlJournalReport {
	title: string;
	subTitle: string;
	lines: {
		tanggalIso: string;
		tanggal: string;
		voucher: string;
		line: number;
		accountId: string;
		namaPerkiraan: string;
		debet: number;
		kredit: number;
		keterangan: string;
	}[];
}

/** Report › Buku Besar: the user's parameter row — the account and the date range (ISO dates, '' when unset). */
export interface BukuBesarParams {
	accountId: string;
	namaPerkiraan: string;
	from: string;
	to: string;
}

/** Report › Buku Besar: one account's opening balance and posted journal lines in a range, from `sp_rpt_GL_BukuBesar`. */
export interface BukuBesarReport {
	title: string;
	subTitle: string;
	accountId: string;
	namaPerkiraan: string;
	lines: {
		tanggalIso: string;
		tanggal: string;
		voucher: string;
		keterangan: string;
		debet: number;
		kredit: number;
		saldoAkhir: number;
	}[];
}

/** Report › Mutasi Hutang › Rekapan: per supplier, from `sp_rpt_mutasi_rekapan_hutang`. */
export interface MutasiHutangRekapanReport {
	title: string;
	subTitle: string;
	lines: { supplierId: string; namaSupplier: string; saldoAwal: number; pembelian: number; pembayaran: number; saldoAkhir: number }[];
}

/** Report › Mutasi Hutang › Detail: per supplier invoice, from `sp_rpt_mutasi_detail_hutang`. */
export interface MutasiHutangDetailReport {
	title: string;
	subTitle: string;
	lines: {
		supplierId: string;
		namaSupplier: string;
		noFaktur: string;
		tglFaktur: string;
		tglJthTempo: string;
		jenisDokumen: string;
		saldoAwal: number;
		pembelian: number;
		pembayaran: number;
		saldoAkhir: number;
	}[];
}

/** Report › Aging Hutang › Rekapan: per supplier, from `sp_rpt_aging_rekapan_hutang`. */
export interface AgingHutangRekapanReport {
	title: string;
	subTitle: string;
	lines: {
		supplierId: string;
		namaSupplier: string;
		belumJatuhTempo: number;
		hari1: number;
		hari16: number;
		hari31: number;
		hari45: number;
		total: number;
	}[];
}

/** Report › Aging Hutang › Detail: per supplier invoice, from `sp_rpt_aging_detail_hutang`. */
export interface AgingHutangDetailReport {
	title: string;
	subTitle: string;
	lines: {
		supplierId: string;
		namaSupplier: string;
		noFaktur: string;
		tglFakturIso: string;
		tglFaktur: string;
		tglJthTempo: string;
		jenisDokumen: string;
		saldoAkhir: number;
		belumJatuhTempo: number;
		hari1: number;
		hari16: number;
		hari31: number;
		hari45: number;
	}[];
}

/** Report › Mutasi Piutang › Aging Piutang (Rekap): one customer's receivables by days past due, from `sp_Retrieve_Aging_AR_Rekap`. */
export interface AgingPiutangRekapItem {
	/** `CustID`. */
	id: string;
	periodeIso: string;
	custId: string;
	namaCustomer: string;
	salesman: string;
	/** `-H`: due today, or more than a week away. */
	h0: number;
	/** `H-7`: due within the coming week. */
	h7: number;
	/** 1-7, 8-15, 16-30, 31-60 and over 60 days late. */
	d1: number;
	d8: number;
	d16: number;
	d31: number;
	d60: number;
	total: number;
}

/** The amount columns of {@link AgingPiutangRekapItem}, in the order the grid shows them. */
export const AGING_PIUTANG_BUCKETS = ['h0', 'h7', 'd1', 'd8', 'd16', 'd31', 'd60', 'total'] as const;
export type AgingPiutangBucket = (typeof AGING_PIUTANG_BUCKETS)[number];

/** Report › Mutasi Piutang › Aging Piutang: one unpaid invoice of a customer (`sp_Retrieve_Aging_AR_Detail`). */
export interface AgingPiutangDetailItem {
	id: string;
	periodeIso: string;
	custId: string;
	namaCustomer: string;
	topDays: number;
	limitKredit: number;
	salesmanMaster: string;
	salesmanId: string;
	namaSalesman: string;
	noFaktur: string;
	tglFaktur: string;
	noKwitansi: string;
	tglKwitansi: string;
	tglJthTempo: string;
	/** Days past due as of the Periode date (negative: not yet due). */
	umur: number;
	h0: number;
	h7: number;
	d1: number;
	d8: number;
	d16: number;
	d31: number;
	d60: number;
	total: number;
}

/** Report › Mutasi Piutang › Mutasi Piutang (Rekap): a customer's receivable movement in the Periode's month (`sp_Retrieve_Mutasi_AR_Rekap`). */
export interface MutasiPiutangRekapItem {
	id: string;
	/** First day of the month shown, ISO. */
	periodeIso: string;
	custId: string;
	namaCustomer: string;
	saldoAwal: number;
	penjualan: number;
	pembayaran: number;
	saldoAkhir: number;
}

export const MUTASI_PIUTANG_BUCKETS = ['saldoAwal', 'penjualan', 'pembayaran', 'saldoAkhir'] as const;
export type MutasiPiutangBucket = (typeof MUTASI_PIUTANG_BUCKETS)[number];

/** One invoice of a customer in that month (`sp_Retrieve_Mutasi_AR_Detail`). */
export interface MutasiPiutangDetailItem {
	id: string;
	periodeIso: string;
	custId: string;
	namaCustomer: string;
	salesmanId: string;
	namaSalesman: string;
	noFaktur: string;
	tglFaktur: string;
	tglKwitansi: string;
	topDays: number;
	tglJthTempo: string;
	saldoAwal: number;
	penjualan: number;
	pembayaran: number;
	saldoAkhir: number;
}

/** Report › Neraca "Range Data": the user's own parameter row — the year and month, and the report layout it is printed from. */
export interface NeracaRange {
	tahun: number | null;
	/** 1-12. */
	bulan: number | null;
	/** `UrutID1`: the layout (GL Design Report) the Neraca is built from. */
	reportId: string;
	/** `Nama1`: its name. */
	namaReport: string;
}

/** One line of the user's generated Neraca (`RPT_NERACA`): the label and the twelve months, already formatted as text by the report SP. */
export interface NeracaLine {
	id: string;
	reportLine: number;
	keterangan: string;
	/** Jan..Des, in that order. */
	bulan: string[];
}
