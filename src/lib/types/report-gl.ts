/**
 * Report › GL (COT ReportGL1-3), read from the posted G/L journals (GLJurnal1 / GLJurnal2) like the
 * old procedures:
 *   listing  Listing Jurnal (sp_rpt_gl_listing), a date range
 *   ledger   Buku Besar (sp_rpt_gl_ledger), a date range and one perkiraan
 *   trial    Neraca Percobaan (TF_TrialBalance), a month
 * The choice is the user's, saved in aspnet_Users_Parameters (TglStart, TglEnd, AccountNo, Periode)
 * like the old Retrieve dialogs (dialog_tgl_tgl, dialog_tgl_tgl_kode_perkiraan, dialog_periode).
 */
export type GlReport = 'listing' | 'ledger' | 'trial';
export type GlParamKind = 'range' | 'range-account' | 'periode';

/** The route segment under /gl/report. */
export const GL_REPORT_SLUG: Record<GlReport, string> = { listing: 'listing-jurnal', ledger: 'buku-besar', trial: 'neraca-percobaan' };

export interface GlReportColumn {
	key: string;
	label: string;
	type?: 'text' | 'date' | 'number';
	/** Summed in the grid footer and the printed totals. */
	sum?: boolean;
}

export interface GlReportDef {
	/** The menu / page title. */
	title: string;
	/** The printed title (the procedure's Tile3). */
	printTitle: string;
	params: GlParamKind;
	columns: GlReportColumn[];
	/** The print's GroupHeaderBand1 condition, with a sub total per group. */
	groupBy?: string;
}

const num = (key: string, label: string, sum = true): GlReportColumn => ({ key, label, type: 'number', sum });

/** The old grids' columns (grid1 of ReportGL1-3). */
export const GL_REPORT: Record<GlReport, GlReportDef> = {
	listing: {
		title: 'Listing Jurnal',
		printTitle: 'LISTING TRANSAKSI',
		params: 'range',
		groupBy: 'noVoucher',
		columns: [
			{ key: 'tgl', label: 'Tanggal', type: 'date' },
			{ key: 'noVoucher', label: 'No Voucher#' },
			num('lineId', 'Line#', false),
			{ key: 'accountId', label: 'Account#' },
			{ key: 'accountName', label: 'Account Name' },
			num('debet', 'Debet'),
			num('kredit', 'Kredit'),
			{ key: 'keterangan', label: 'Keterangan' }
		]
	},
	ledger: {
		title: 'Buku Besar',
		printTitle: 'BUKU BESAR',
		params: 'range-account',
		columns: [
			{ key: 'tgl', label: 'Tanggal', type: 'date' },
			{ key: 'noVoucher', label: 'No Voucher#' },
			num('saldoAwal', 'Saldo Awal', false),
			num('debet', 'Debet'),
			num('kredit', 'Kredit'),
			num('saldoAkhir', 'Saldo Akhir', false),
			{ key: 'keterangan', label: 'Keterangan' }
		]
	},
	trial: {
		title: 'Neraca Percobaan',
		printTitle: 'NERACA PERCOBAAN',
		params: 'periode',
		columns: [
			{ key: 'accountNo', label: 'Account No' },
			{ key: 'accountName', label: 'Account Name' },
			{ key: 'tipeAccount', label: 'Tipe Account' },
			num('saldoAwal', 'Saldo Awal'),
			num('mutasiDebet', 'Mutasi Debet'),
			num('mutasiKredit', 'Mutasi Kredit'),
			num('saldoAkhir', 'Saldo Akhir')
		]
	}
};

/** The user's saved choice. Dates yyyy-mm-dd, periode yyyy-mm. */
export interface GlPilihan {
	tglStart: string;
	tglEnd: string;
	periode: string;
	/** Buku Besar's perkiraan. */
	accountNo: string;
	accountName: string;
}

/** A report row: `id` plus the report's column keys; Neraca Percobaan adds `header` (TipePosted 0). */
export type GlReportRow = { id: string } & Record<string, string | number>;

/* ---- Rugi / Laba and Neraca (ReportGL4-5) ----------------------------------------------------- */

/**
 * The designed statements (rpt_akuntansi_rugilaba / rpt_akuntansi_neraca): lines in Urut order
 * (GLReport_RugiLaba / GLReport_Neraca), each line's perkiraan with their sign (the _Detail
 * tables), and the running totals T1-T3. The designer is one for every member, as in COT.
 */
export type GlStatement = 'rugilaba' | 'neraca';

export interface GlStatementDef {
	title: string;
	/** The procedure's SubTitle. */
	subTitle: string;
	slug: string;
	/** What a line's perkiraan contribute. */
	basis: string;
}

export const GL_STATEMENT: Record<GlStatement, GlStatementDef> = {
	rugilaba: { title: 'Rugi / Laba', subTitle: 'RUGI - LABA', slug: 'rugi-laba', basis: 'mutasi bulan itu (Debet - Kredit)' },
	neraca: { title: 'Neraca', subTitle: 'NERACA', slug: 'neraca', basis: 'saldo akhir bulan itu' }
};

/** "Tipe ?": B Blank, R Ambil Rekapan (the line's perkiraan), T1-T3 a running total. */
export type GlLineTipe = 'B' | 'R' | 'T1' | 'T2' | 'T3';
/** What the line does to T1 / T2 / T3: B nothing, 0 reset, + add, - subtract. */
export type GlFormula = 'B' | '0' | '+' | '-';

export const LINE_TIPE: { value: GlLineTipe; label: string }[] = [
	{ value: 'B', label: 'Blank' },
	{ value: 'R', label: 'Ambil Rekapan' },
	{ value: 'T1', label: 'T1' },
	{ value: 'T2', label: 'T2' },
	{ value: 'T3', label: 'T3' }
];
export const FORMULA: { value: GlFormula; label: string }[] = [
	{ value: 'B', label: 'Blank' },
	{ value: '0', label: '0' },
	{ value: '+', label: '+' },
	{ value: '-', label: '-' }
];

export interface GlDesignLine {
	lineId: number;
	urut: number;
	/** "Print ?". */
	statusShow: boolean;
	keterangan: string;
	tipe: GlLineTipe;
	formula1: GlFormula;
	formula2: GlFormula;
	formula3: GlFormula;
	detailCount: number;
}

export interface GlDesignDetail {
	id: number;
	lineId: number;
	accountNo: string;
	/** Empty when the perkiraan is not one of the member's. */
	accountName: string;
	/** "Saldo Normal ?": 1 Debet, -1 Kredit. */
	statusPengali: 1 | -1;
}

/** A statement line with its value: Nilai is printed, Hasil is what the formulas add. */
export interface GlStatementRow {
	lineId: number;
	urut: number;
	keterangan: string;
	tipe: GlLineTipe;
	statusShow: boolean;
	nilai: number;
	hasil: number;
}
