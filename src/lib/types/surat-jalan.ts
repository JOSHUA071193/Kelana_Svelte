/**
 * Surat Jalan: when a rekapan is sent to production (Rekap SO › Proses Produksi) each of its SO
 * gets a draft Surat Jalan (`dbo.sd_SJ_Draft1` header, `dbo.sd_SJ_Draft2` lines). This page lists the
 * processed rekapan of a Tgl Kirim and prints those drafts.
 */

/** A processed rekapan of the Tgl Kirim, with what its Surat Jalan add up to. */
export interface SjBatch {
	/** `RekapanSOID1`. */
	id: string;
	name: string;
	processedBy: string;
	/** YYYY-MM-DD HH:mm. */
	processedAt: string;
	/** Surat Jalan of its SO that are not cancelled. */
	sjCount: number;
	/** Sum of `QtyKirim × Berat`, kg. */
	weight: number;
	/** Sum of `QtyKirim × HargaJual`. */
	total: number;
}

/** One Surat Jalan (one SO) in a rekapan, as the list shows it. */
export interface SjRow {
	/** `UrutID1` of the SO (= of its Surat Jalan). */
	id: string;
	/** `sd_SJ_Draft1.BuktiID`, e.g. SJN/20261017/338. */
	sjNumber: string;
	soNumber: string;
	/** `ReffBuktiID` of the SO. */
	reference: string;
	poNumber: string;
	customerName: string;
	recipientName: string;
	address: string;
	channelName: string;
	/** `JamKirim`, "HH:MM - HH:MM". */
	deliveryTime: string;
	/** `RakID` — where the goods are staged. */
	rack: string;
	itemCount: number;
	weight: number;
	total: number;
	/** How many times it was reprinted (`PrintCount`); the first print is not counted. */
	reprintCount: number;
}

/** One line of a Surat Jalan. */
export interface SjLine {
	line: number;
	productId: string;
	productName: string;
	unit: string;
	qtyOrder: number;
	qtyShip: number;
	/** `QtyKirim × Berat`, kg. */
	weight: number;
	total: number;
}

/** Everything one printed Surat Jalan holds. */
export interface SjPrint {
	id: string;
	sjNumber: string;
	/** `BuktiID` of the SO — what the barcode encodes. */
	soNumber: string;
	soReference: string;
	poNumber: string;
	orderType: string;
	customerName: string;
	contactName: string;
	contactPhone: string;
	/** YYYY-MM-DD. */
	deliveryDate: string;
	deliveryTime: string;
	address: string;
	rack: string;
	/** The channel's `NamaTemplateReportSJ`; `sjLayout()` says how it looks. */
	template: string;
	/** "#2" on a reprint, '' on the first print. */
	reprintMark: string;
	disclaimer1: string;
	disclaimer2: string;
	/** Copies to print: ORIGINAL, COPY-1, … (`mCustomer.RangkapSJ`). */
	copies: number;
	lines: SjLine[];
}
