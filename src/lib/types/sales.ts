/**
 * Sales Order as the legacy app keeps it: header `dbo.sd_SO1`, items `dbo.sd_SO2`. Every source —
 * web orders, order files, B2B, manual entry — ends up here once approved upstream. The Online
 * tab is the exception: it shows incoming online orders still waiting in `sd_SO3_Header` /
 * `sd_SO3_Detail`, which `sp_Approved_sd_SO3_header` turns into an `sd_SO1` SO.
 */

/** Derived from `StatusBatal` → `StatusProses` → `StatusApproved`, in that order. */
export type SalesOrderStatus = 'Belum Approve' | 'Approved' | 'Diproses' | 'Batal';

export interface SalesOrder {
	/** `UrutID1` — `BuktiID` stays empty until the SO is approved, so it can't be the key. */
	id: string;
	/** `BuktiID`, e.g. SON/202610/04021 (online) or SOF/202610/0118 (offline); '' before approval. */
	soNumber: string;
	/** YYYY-MM-DD. */
	soDate: string;
	deliveryDate: string;
	/** `JamKirim`, e.g. "08:00 - 10:00". */
	deliveryTime: string;
	customerId: string;
	customerName: string;
	recipientName: string;
	salesmanName: string;
	channelName: string;
	/** Offline list: the address it is delivered to. */
	deliveryAddress?: string;
	/** When it was entered, YYYY-MM-DD HH:mm. */
	createdAt?: string;
	/** From `TipeTransaksi`: Online, Offline or B2B. */
	source: string;
	/** `JenisOrder`: the customer's category of the order (B2B fills it); '' on Online and Offline orders. */
	orderType: string;
	/** `ReffBuktiID` — Reff SO: the order's own reference (the incoming document number, or the Reff S/O typed on a manual order). */
	reference?: string;
	poNumber: string;
	itemCount: number;
	/** Sum of the items' `total` (`QtyProses × HargaJual`); Ongkir and Biaya Lain not included. */
	total: number;
	status: SalesOrderStatus;
	/** `UserName` — who entered it. */
	createdBy: string;
	/** Online tab only (incoming orders): whether it is mapped well enough to approve. */
	mapping?: OnlineOrderMapping;
}

export interface SalesOrderItem {
	id: string;
	/** `UrutPilih`. */
	line: number;
	productId: string;
	productName: string;
	/** `NamaBarang_vs_Customer` — the customer's own name for it, when the order came with one. */
	customerProductName: string;
	unit: string;
	qtyOrder: number;
	qtyProcessed: number;
	price: number;
	total: number;
}

export interface SalesOrderDetail extends SalesOrder {
	express: boolean;
	recipientAddress: string;
	recipientPostalCode: string;
	phone: string;
	email: string;
	notes: string;
	shippingCost: number;
	otherCost: number;
	uniqueCode: number;
	paymentRef: string;
	entryMode: string;
	createdAt: string;
	updatedAt: string;
	processedBy: string;
	processedAt: string;
	cancelledBy: string;
	cancelledAt: string;
	items: SalesOrderItem[];
}

/** The Tgl Kirim range the list is read for; both ends inclusive, YYYY-MM-DD. */
export interface DeliveryRange {
	from: string;
	to: string;
}

/**
 * The SO list's tabs. Online: incoming online orders not yet approved (`sd_SO3_Header`), from the
 * delivery processing date on. Offline: the unapproved manual orders (`sd_SO1`, `StatusEntry = MANUAL`), no
 * range; once approved they move to History. B2B: that source's SO, every status, within a Tgl Kirim
 * range. History: every source in `sd_SO1`, approved, not processed and not cancelled,
 * from the delivery processing date on.
 */
export type SalesOrderTab = 'online' | 'offline' | 'b2b' | 'history';

export type SalesOrderScope =
	| { tab: 'online'; processDate: string }
	| { tab: 'offline'; draft: true }
	| { tab: 'b2b'; incoming: true }
	| { tab: 'history'; processDate: string; draft?: false };

/** B2B orders waiting to be approved, read from the B2B database. */
export type IncomingB2BScope = Extract<SalesOrderScope, { incoming: true }>;

/** The tabs that read `sd_SO1`. */
export type PostedOrderScope = Exclude<SalesOrderScope, { tab: 'online' } | { tab: 'b2b' }>;

/** An incoming online order is ready to approve only once its customer and every item are mapped. */
export type OnlineOrderMapping = 'Lengkap' | 'Belum lengkap';

/** One line of `sd_SO3_Detail`, as the order came in, with the product it is mapped to. */
export interface OnlineOrderItem {
	id: string;
	/** `ID_PRODUK` — the ordering side's own product code. */
	productCode: string;
	/** `NAMA_PRODUK` — as ordered. */
	productName: string;
	/** `Map_ProdukID`; '' while unmapped, which blocks approval. */
	mappedProductId: string;
	mappedProductName: string;
	/** The mapped product's `StatusAktif`; null while unmapped. An inactive one blocks approval too. */
	mappedProductActive: boolean | null;
	unit: string;
	/** `KEMASAN` — approval multiplies the qty by it and divides the price. */
	pack: number;
	qty: number;
	price: number;
	/** `QTY × HARGA_SATUAN`, as the approval totals it. */
	total: number;
}

/** One incoming online order (`sd_SO3_Header` + `sd_SO3_Detail`), not yet approved into `sd_SO1`. */
export interface OnlineOrderDetail extends SalesOrder {
	/** `NAMA_CUSTOMER` — as ordered; `customerName` is the mapped customer's. */
	orderedCustomerName: string;
	customerMapped: boolean;
	/** `CHANNEL` — where it came from, e.g. the ordering site's URL. */
	channelSource: string;
	recipientAddress: string;
	recipientPostalCode: string;
	phone: string;
	email: string;
	notes: string;
	shippingCost: number;
	otherCost: number;
	uniqueCode: number;
	createdAt: string;
	items: OnlineOrderItem[];
}

/** Where a duplicated SO lands: Online and B2B come back as a waiting online order, Offline as an unapproved SO. */
export type DuplicateTarget = { kind: 'online'; id: string } | { kind: 'so'; id: string };

/** What one order of a bulk approve came to; a refusal carries the approval's own message. */
export type ApproveOutcome = { id: string } & ({ ok: true; soNumber: string } | { ok: false; message: string });

/**
 * The two Excel/CSV imports on the Online tab. Both fill a staging table kept per user — Import SO 1
 * `sd_SO4` (customer and item named as the order file spells them), Import SO 2 `sd_SO8` (customer
 * and product by code) — which the user then approves into incoming online orders.
 */
export type SoImportKind = 1 | 2;

/** What waits for the signed-in user to approve. */
export interface SoImportSummary {
	rows: number;
	/** The orders those rows become: one per PO + Tgl Kirim + customer (Import 1) / per order no. (Import 2). */
	documents: number;
	/** Qty × price over every row. */
	amount: number;
	/** Rows the approval would refuse; each says why in `SoImportLine.issue`. */
	invalid: number;
}

/** One pending line as the dialog lists it. */
export interface SoImportLine {
	/** `LineID` (Import 1) / `UrutID` (Import 2). */
	id: string;
	docNo: string;
	/** `Cust` / `Item` as the file spells them (Import 1); '' on Import 2, which has codes. */
	fileCustomer: string;
	fileItem: string;
	/** Whether customer / product resolved to master data; an unresolved one can be mapped from the list. */
	customerMapped: boolean;
	productMapped: boolean;
	unit: string;
	/** `Harga` as the file gave it (Import 1); null on Import 2, which has none. */
	filePrice: number | null;
	/** Price list price minus the file's price (Import 1); null when either is missing. */
	priceDiff: number | null;
	/** YYYY-MM-DD. */
	deliveryDate: string;
	customer: string;
	product: string;
	qty: number;
	price: number;
	total: number;
	/** Why the approval would refuse this line; '' when it is fine. */
	issue: string;
	/** Import 2's own columns, as the old grid showed them; '' on Import 1. */
	orderDate: string;
	recipient: string;
	address: string;
	postalCode: string;
	phone: string;
	productId: string;
	createdAt: string;
}

// --- Offline (manual entry) ---------------------------------------------------------

/**
 * A manual SO (`sd_SO1`, `StatusEntry = 'MANUAL'`) with what the entry form edits. While it is
 * unapproved it is a draft: header, lines and approval can still change.
 */
export interface LineRule {
	/** Smallest qty that may be ordered; 0 when there is none. */
	minOrder: number;
	/** The qty has to be a multiple of this; 0 when the product doesn't enforce one. */
	multiple: number;
}

export interface OfflineDraftDetail extends SalesOrderDetail {
	/** `minOrder` / `multiple` of each line, by line id — shown under the product and checked on save. */
	lineRules: Record<string, LineRule>;
	deliveryId: string;
	deliveryAddress: string;
	/** `ReffBuktiID` — the order's own reference, `-` when none. */
	reference: string;
	/** Not approved yet, so the page can still edit it. */
	editable: boolean;
}

/** One pick in the customer lookup. */
export interface OfflineCustomerOption {
	id: string;
	name: string;
	type: string;
	channelName: string;
	salesmanName: string;
	/** The customer's usual receiving window ("08:00 - 10:00") when stored in that form, else ''. */
	deliveryTime: string;
}

export interface CustomerDeliveryOption {
	id: string;
	address: string;
	isDefault: boolean;
}

/** A product on the order's price list that isn't on the order yet. */
export interface PriceListItem {
	productId: string;
	name: string;
	unit: string;
	price: number;
	minOrder: number;
}

// --- Incoming B2B ---------------------------------------------------------------------

/** One line of an incoming B2B order (`sp_Retrieve_SO2_B2B`). */
export interface B2BOrderItem {
	line: number;
	productId: string;
	productName: string;
	unit: string;
	qty: number;
	price: number;
	total: number;
}

/** An order waiting for approval, as `sp_Retrieve_SO1_B2B` lists it, with its lines. */
export interface B2BOrderDetail extends SalesOrder {
	recipientAddress: string;
	recipientPostalCode: string;
	phone: string;
	email: string;
	notes: string;
	items: B2BOrderItem[];
}
