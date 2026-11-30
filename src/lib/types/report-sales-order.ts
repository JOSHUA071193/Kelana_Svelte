/**
 * Report Sales Order — the processed (not cancelled) Sales Orders delivered in a period, with what
 * their Surat Jalan actually carried. Replaces the old `SalesOrder.aspx` (`sp_Report_SalesOrder`),
 * which was one flat list of item lines; here the same lines are summed per SO, customer and item.
 */

export type ReportSoTab = 'so' | 'customer' | 'barang' | 'detail';

/** What every part of the page is narrowed to: the delivery period and two header-level choices. */
export interface ReportSoScope {
	/** YYYY-MM-DD, Tgl Kirim. */
	from: string;
	to: string;
	/** `sd_SO1.TipeTransaksi` as stored ("1.Order Online"); '' = all. */
	orderType: string;
}

/**
 * How an SO went, from its lines: cancelled delivery, goods sent back, sent short, or complete.
 * Stored as the label so the grid filter and the summary tiles share one value.
 */
export type ReportSoCondition = 'Lengkap' | 'Kirim kurang' | 'Ada kembali' | 'Batal kirim';

/** One Sales Order: its header and its lines summed. */
export interface ReportSoRow {
	id: string;
	deliveryDate: string;
	orderDate: string;
	orderType: string;
	deliveryTime: string;
	soNumber: string;
	reference: string;
	sjNumber: string;
	/** `StatusKeteranganKembali` of the Surat Jalan: TERIMA PENUH / TERIMA SEBAGIAN / BATAL KIRIM, '' when none yet. */
	sjStatus: string;
	customerName: string;
	recipientName: string;
	channel: string;
	rekapan: string;
	createdBy: string;
	items: number;
	totalOrder: number;
	totalSent: number;
	/** Order − sent. */
	shortfall: number;
	totalReturned: number;
	/** Sent ÷ order × 100; null when nothing was ordered. */
	fulfilment: number | null;
	condition: ReportSoCondition;
}

export interface ReportSoCustomerRow {
	id: string;
	customerName: string;
	customerType: string;
	channel: string;
	orders: number;
	items: number;
	totalOrder: number;
	totalSent: number;
	shortfall: number;
	totalReturned: number;
	fulfilment: number | null;
	/** SOs that were not complete (short, returned or cancelled). */
	problemOrders: number;
}

export interface ReportSoItemRow {
	id: string;
	productName: string;
	orders: number;
	qtyOrder: number;
	qtySent: number;
	/** Ordered but not sent, summed over the lines that fell short. */
	qtyShort: number;
	qtyReturned: number;
	totalOrder: number;
	totalSent: number;
	/** Sent value ÷ sent qty: the price actually charged on average. */
	avgPrice: number | null;
	fulfilment: number | null;
}

/** One item line — the old report's row, column for column. */
export interface ReportSoLineRow {
	id: string;
	soId: string;
	deliveryDate: string;
	orderDate: string;
	orderType: string;
	deliveryTime: string;
	soNumber: string;
	reference: string;
	sjNumber: string;
	sjStatus: string;
	customerId: string;
	customerName: string;
	recipientName: string;
	channel: string;
	customerType: string;
	rekapan: string;
	createdBy: string;
	createdAt: string;
	updatedAt: string;
	productId: string;
	productName: string;
	weight: number | null;
	qtyOrder: number;
	qtySent: number;
	qtyReturned: number;
	price: number;
	totalOrder: number;
	totalSent: number;
}

export interface ReportSoDay {
	date: string;
	orders: number;
	totalOrder: number;
	totalSent: number;
}

export interface ReportSoShare {
	label: string;
	orders: number;
	totalOrder: number;
	totalSent: number;
}

export interface ReportSoSummary {
	orders: number;
	customers: number;
	lines: number;
	totalOrder: number;
	totalSent: number;
	totalReturned: number;
	/** SOs per condition. */
	conditions: Record<ReportSoCondition, number>;
	days: ReportSoDay[];
	/** Per `TipeTransaksi` as stored ("1.Order Online"); '' = none. */
	orderTypes: ReportSoShare[];
	/** Per Surat Jalan status; '' = no status yet. */
	sjStatuses: ReportSoShare[];
}

/** What the scope pickers offer. */
export interface ReportSoOptions {
	orderTypes: string[];
}
