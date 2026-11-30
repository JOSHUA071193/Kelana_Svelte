/**
 * Piutang & Kredit Limit — what customers still owe, by how overdue it is (per salesman), and how
 * much of each customer's credit limit is used by unpaid invoices and by sent SOs not yet invoiced.
 * Replaces the old `PiutangBySalesman.aspx` (Aging Piutang Customer, Piutang) and
 * `KreditLimitCust.aspx`. A user sees their own salesman and the ones under it unless they may see
 * every salesman (see `$lib/server/services/salesman-scope`).
 */

export type PiutangTab = 'aging' | 'kredit';

/** One customer of one salesman, its open invoices bucketed by days past due (old `sp_Retrieve_Aging_AR_BySalesman`). */
export interface PiutangAging {
	/** `${salesmanId}|${customerId}`. */
	id: string;
	salesmanId: string;
	salesman: string;
	customerId: string;
	customer: string;
	/** Due today, or not due for more than a week. */
	notDue: number;
	/** Due within the coming week. */
	dueSoon: number;
	overdue1to7: number;
	overdue8to15: number;
	overdue16to30: number;
	overdue31to60: number;
	overdueOver60: number;
	total: number;
	invoices: number;
}

/** One open invoice, for the aging panel. */
export interface PiutangInvoice {
	/** `ARID`. */
	id: string;
	invoiceNumber: string;
	/** YYYY-MM-DD. */
	invoiceDate: string;
	receiptNumber: string;
	receiptDate: string;
	dueDate: string;
	topDays: number;
	/** Days past due (negative: not due yet). */
	age: number;
	amount: number;
	paid: number;
	outstanding: number;
}

/** One customer (branches summed into their head office), its limit against what is owed (old `sp_Retrieve_KreditLimitCust`). */
export interface KreditLimitRow {
	/** `CustID`. */
	id: string;
	customer: string;
	businessType: string;
	topControl: boolean;
	limitControl: boolean;
	topDays: number;
	limit: number;
	/** Unpaid invoices. */
	invoiceValue: number;
	invoices: number;
	/** Sent SOs (an SJ, not cancelled) not invoiced yet. */
	soValue: number;
	orders: number;
	/** Of the unpaid invoices, those past their due date. */
	overdueValue: number;
	/** invoiceValue + soValue. */
	credit: number;
	/** limit − credit. */
	remaining: number;
	/** remaining / limit, %; null without a limit. */
	remainingPct: number | null;
	/** The limit is used up (remaining below zero) — only when the customer has a limit. */
	overLimit: boolean;
}

/** One unpaid invoice in a customer's kredit panel. */
export interface KreditInvoice {
	id: string;
	customer: string;
	invoiceNumber: string;
	invoiceDate: string;
	dueDate: string;
	receiptNumber: string;
	receiptDate: string;
	/** Days past due (negative: not due yet). */
	age: number;
	outstanding: number;
}

/** One sent, not-invoiced SO in a customer's kredit panel. */
export interface KreditSo {
	id: string;
	customer: string;
	deliveryDate: string;
	soNumber: string;
	poNumber: string;
	sjNumber: string;
	value: number;
}

export interface PiutangSummary {
	/** Aging: the date the ages are counted on. */
	asOf: string;
	total: number;
	overdue: number;
	overdueOver60: number;
	customers: number;
	/** Kredit tab. */
	credit: number;
	overLimit: number;
	allSalesmen: boolean;
	readAt: string;
}
