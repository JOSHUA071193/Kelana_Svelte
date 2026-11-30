/**
 * Form Pra Invoice: the processed, not cancelled SO of a Tgl Kirim for customers marked "Status Pra
 * Invoice" (`mCustomer.StatusPraInvoice`), printed as a Pra Invoice or an Invoice — one form, two titles
 * (`rpt_form_prainvoice.mrt` / `rpt_form_invoice.mrt` in the old app, both fed by `sp_rpt_form_prainvoice`).
 */

/** One SO in the list, the columns the old grid showed. */
export interface PraInvoiceRow {
	/** `UrutID1` of the SO. */
	id: string;
	/** YYYY-MM-DD. */
	deliveryDate: string;
	soNumber: string;
	/** `ReffBuktiID` of the SO. */
	reference: string;
	/** `sd_SJ_Draft1.BuktiID`; empty while the SO has no Surat Jalan, and then it can't be printed. */
	sjNumber: string;
	customerType: string;
	channelName: string;
	customerName: string;
	customerAddress: string;
	recipientName: string;
	recipientAddress: string;
	/** Sum of `QtyProses × HargaJual`. */
	total: number;
	userName: string;
}

export interface PraInvoiceLine {
	line: number;
	productName: string;
	unit: string;
	qty: number;
	price: number;
	total: number;
}

/** What one printed form needs — the columns `sp_rpt_form_prainvoice` returned. */
export interface PraInvoicePrint {
	id: string;
	soNumber: string;
	/** `NoPO`, else `ReffBuktiID`. */
	poNumber: string;
	sjNumber: string;
	/** YYYY-MM-DD, shown as "Tanggal Terima". */
	deliveryDate: string;
	/** Online / Offline. */
	orderType: string;
	/** "Kepada": a branch is billed to its head office, under the head office's name and address. */
	billToName: string;
	billToAddress: string;
	customerName: string;
	shipping: number;
	uniqueCode: number;
	/** By product name, as the old form sorted them. */
	lines: PraInvoiceLine[];
}

/** The letterhead: `gl_site` S001. */
export interface PraInvoiceCompany {
	name: string;
	address: string;
	city: string;
	phone: string;
	/** The column is `Fax`; it holds the website. */
	web: string;
}
