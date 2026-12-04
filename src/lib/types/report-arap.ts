/**
 * Report › AR and Report › AP (COT ReportAR1-5 / ReportAP1-5). Every report reads dbo.ARAP (the
 * AR / AP Penjualan, Pembelian and Retur pages) and the posted GL journal lines that pay them, as
 * the old stored procedures do; AR and AP differ only in AccountTipe, ARID / APID and labels.
 *   listing  Listing Transaksi (sp_rpt_*_listing1) + Listing Pembayaran (sp_rpt_*_pembayaran1), a date range
 *   kartu    Kartu Piutang / Hutang (sp_rpt_*_ledger), a date range and one customer / supplier
 *   mutasi   Mutasi (TF_MutasiAR / AP), a month
 *   detail   Detail Mutasi: each invoice's balance at the month's end (sp_rpt_*_detail_ar / ap)
 *   aging    Aging: the same balances by age (sp_rpt_*_detail_aging)
 * The choice is the user's, saved in aspnet_Users_Parameters (TglStart, TglEnd, CustomerID /
 * SupplierID, Periode) like the old Retrieve dialogs.
 */
export type ArapSide = 'ar' | 'ap';
export type ArapReport = 'listing' | 'kartu' | 'mutasi' | 'detail' | 'aging';
export type ArapDataset = 'transaksi' | 'pembayaran' | 'kartu' | 'mutasi' | 'detail' | 'aging';
/** The Retrieve dialog: dialog_tgl_tgl, dialog_tgl_tgl_kode_customer / _supplier or dialog_periode. */
export type ArapParamKind = 'range' | 'range-party' | 'periode';

/** The route segment under /ar/report and /ap/report. */
export const REPORT_SLUG: Record<ArapReport, string> = { listing: 'listing', kartu: 'kartu', mutasi: 'mutasi', detail: 'detail-mutasi', aging: 'aging' };

export interface ArapSideMeta {
	label: 'AR' | 'AP';
	party: 'Customer' | 'Supplier';
	partyShort: 'Cust.ID#' | 'Supplier ID#';
	/** "Piutang" / "Hutang". */
	doc: 'Piutang' | 'Hutang';
}

export const ARAP_SIDE: Record<ArapSide, ArapSideMeta> = {
	ar: { label: 'AR', party: 'Customer', partyShort: 'Cust.ID#', doc: 'Piutang' },
	ap: { label: 'AP', party: 'Supplier', partyShort: 'Supplier ID#', doc: 'Hutang' }
};

export interface ArapColumn {
	key: string;
	label: string;
	type?: 'text' | 'date' | 'number';
	/** Summed in the grid footer and the printed totals, like the old aggregate="Sum". */
	sum?: boolean;
}

export interface ArapDatasetDef {
	/** The printed title (the procedure's Tile3). */
	title: string;
	columns: ArapColumn[];
	/** The print's GroupHeaderBand1 condition, with a sub total per group. */
	groupBy?: string;
}

export interface ArapReportDef {
	/** The menu / page title. */
	title: string;
	params: ArapParamKind;
	/** One dataset, or the Listing's two tabs. */
	datasets: ArapDataset[];
}

export const reportDef = (side: ArapSide, report: ArapReport): ArapReportDef => {
	const m = ARAP_SIDE[side];
	const defs: Record<ArapReport, ArapReportDef> = {
		listing: { title: `Listing Transaksi ${m.label}`, params: 'range', datasets: ['transaksi', 'pembayaran'] },
		kartu: { title: `Kartu ${m.label}`, params: 'range-party', datasets: ['kartu'] },
		mutasi: { title: `Mutasi ${m.label}`, params: 'periode', datasets: ['mutasi'] },
		detail: { title: `Detail Mutasi ${m.label}`, params: 'periode', datasets: ['detail'] },
		aging: { title: `Aging ${m.label}`, params: 'periode', datasets: ['aging'] }
	};
	return defs[report];
};

/** The old grids' columns (grid1 of ReportAR11, AR12, AR2-5 / their AP twins). */
export const datasetDef = (side: ArapSide, ds: ArapDataset): ArapDatasetDef => {
	const m = ARAP_SIDE[side];
	const party = [
		{ key: 'accountNo', label: m.partyShort },
		{ key: 'accountName', label: `Nama ${m.party}` }
	];
	const sisa = [
		{ key: 'tanggal', label: 'Tanggal', type: 'date' as const },
		{ key: 'noBukti', label: 'No Bukti#' },
		{ key: 'tipeDokumen', label: 'Tipe Dokumen' },
		...party,
		{ key: 'saldo', label: `Sisa ${m.doc}`, type: 'number' as const, sum: true }
	];
	const num = (key: string, label: string): ArapColumn => ({ key, label, type: 'number', sum: true });
	switch (ds) {
		case 'transaksi':
			return {
				title: side === 'ar' ? 'LISTING TRANSAKSI PENJUALAN' : 'LISTING BUKU PEMBELIAN',
				groupBy: 'tipeDokumen',
				columns: [
					{ key: 'tanggal', label: 'Tanggal', type: 'date' },
					{ key: 'noBukti', label: 'No Bukti#' },
					{ key: 'tipeDokumen', label: 'Tipe Dokumen' },
					...party,
					num('dpp', 'DPP'),
					num('ppn', 'PPN'),
					num('tagihan', 'Total Nilai'),
					{ key: 'keterangan', label: 'Keterangan' }
				]
			};
		case 'pembayaran':
			return {
				title: side === 'ar' ? 'LISTING PENERIMAAN PEMBAYARAN PIUTANG' : 'LISTING PEMBAYARAN HUTANG',
				groupBy: 'tgl',
				columns: [
					{ key: 'tgl', label: 'Tanggal', type: 'date' },
					{ key: 'noVoucher', label: 'No Voucher#' },
					{ key: 'kasBank', label: 'Account ID#' },
					{ key: 'melalui', label: side === 'ar' ? 'Penerimaan Melalui' : 'Pembayaran Melalui' },
					{ key: 'noFaktur', label: 'No Faktur#' },
					{ key: 'accountNo', label: m.partyShort },
					{ key: 'accountName', label: `Nama ${m.party}` },
					num('nilaiTagihan', 'Nilai Tagihan'),
					num('nilaiPembayaran', 'Nilai Pembayaran'),
					{ key: 'keterangan', label: 'Keterangan' }
				]
			};
		case 'kartu':
			return {
				title: `KARTU ${m.doc.toUpperCase()}`,
				columns: [
					{ key: 'tgl', label: 'Tanggal', type: 'date' },
					{ key: 'noVoucher', label: 'No Voucher#' },
					{ key: 'saldoAwal', label: 'Saldo Awal', type: 'number' },
					num('debet', 'Debet'),
					num('kredit', 'Kredit'),
					{ key: 'saldoAkhir', label: 'Saldo Akhir', type: 'number' },
					{ key: 'keterangan', label: 'Keterangan' }
				]
			};
		case 'mutasi':
			return {
				title: `DAFTAR MUTASI ${m.doc.toUpperCase()}`,
				columns: [
					...party,
					{ key: 'alamat', label: 'Alamat' },
					{ key: 'kota', label: 'Kota' },
					num('saldoAwal', 'Saldo Awal'),
					num('mutasiDebet', 'Mutasi Debet'),
					num('mutasiKredit', 'Mutasi Kredit'),
					num('saldoAkhir', 'Saldo Akhir')
				]
			};
		case 'detail':
			return { title: `DETAIL SISA ${m.doc.toUpperCase()}`, groupBy: 'accountNo', columns: sisa };
		case 'aging':
			return {
				title: `AGING DETAIL ${m.doc.toUpperCase()}`,
				groupBy: 'accountNo',
				columns: [...sisa, num('bjt', 'BJT'), num('jt15', 'JT. 1-15'), num('jt30', 'JT. 16-30'), num('jt60', 'JT. 31-60'), num('jt61', 'JT. > 60')]
			};
	}
};

export const DATASET_TAB: Record<ArapDataset, string> = {
	transaksi: 'Listing Transaksi',
	pembayaran: 'Listing Pembayaran',
	kartu: 'Kartu',
	mutasi: 'Mutasi',
	detail: 'Detail',
	aging: 'Aging'
};

/** The user's saved choice. Dates yyyy-mm-dd, periode yyyy-mm. */
export interface ArapPilihan {
	tglStart: string;
	tglEnd: string;
	periode: string;
	/** CustomerID (AR) / SupplierID (AP) of Kartu. */
	partyId: string;
	partyName: string;
}

/** A report row: `id` plus the dataset's column keys. Dates are yyyy-mm-dd. */
export type ArapRow = { id: string } & Record<string, string | number>;

/** dropdown_AR_Customer / dropdown_AP_Supplier: the member's AR / AP accounts in mAccount. */
export interface ArapParty extends Record<string, string> {
	accountNo: string;
	accountName: string;
	alamat: string;
	kota: string;
}
