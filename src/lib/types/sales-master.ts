/**
 * Sales › Master Produk & Customer. Produk and Customer are read-only views for the sales team;
 * the two mapping tabs edit the legacy offline-order mappings that `sd_SO4` (orders read from
 * a file) is matched against by exact name.
 */

/** A finished good as `dbo.view_mInventory_FG` shows it (active, `TipeBarang = '3'`). */
export interface SalesProduct {
	id: string;
	name: string;
	/** `ExternalName`. */
	externalName: string;
	unit: string;
	weight: number;
	minOrder: number;
	orderMultiple: number;
	/** `FlagKelipatanOrder`: orders must come in multiples of `orderMultiple`. */
	multipleEnforced: boolean;
	/** Offline names mapped to this product (for "Lihat Mapping"). */
	mappingCount: number;
}

export interface SalesCustomer {
	id: string;
	name: string;
	/** The head office's name; empty for a head office itself. */
	parentName: string;
	marketName: string;
	status: 'active' | 'inactive';
	topDays: number;
	creditLimit: number;
	/** `DueDateControl`. */
	topControl: boolean;
	limitControl: boolean;
	minOrder: number;
	salesmanName: string;
	channelName: string;
	address: string;
	city: string;
	postalCode: string;
	/** `JamTerimaBarang`. */
	receivingHours: string;
	/** Offline names mapped to this customer (for "Lihat Mapping"). */
	mappingCount: number;
}

/**
 * One row of `dbo.sp_Retrieve_Price_Cust(@CustID, @TglKirim)`: what the customer is offered on
 * a delivery date — the market's products priced by the customer's price type, with the head
 * office's order rules. Read only.
 */
export interface CustomerPriceListItem {
	/** `ProdukID`. */
	id: string;
	productName: string;
	/** `NamaExternal`. */
	externalName: string;
	unit: string;
	/** `NamaLevel3`. */
	category: string;
	/** `SortOrderLevel3` — the category's place in the list, which is the default order. */
	categoryOrder: number;
	note: string;
	price: number;
	minOrder: number;
	orderMultiple: number;
	/** `FlagKelipatanOrder`: orders must come in multiples of `orderMultiple`. */
	multipleEnforced: boolean;
	/** YYYY-MM-DD. */
	startDate: string;
	endDate: string;
}

export type OfflineMappingKind = 'produk' | 'customer';

/** One row of `mInventory_Offline_Mapping` / `mCustomer_Offline_Mapping`. */
export interface OfflineMapping {
	/** The name itself — it is the table's key. */
	id: string;
	/** Exactly as stored, leading spaces included: `sd_SO4` matches on it with `=`. */
	name: string;
	targetId: string;
	targetName: string;
	/** Satuan of a product, city of a customer. */
	targetDetail: string;
	/** `Berat` of a product; 0 for a customer. */
	targetWeight: number;
	/** The product / customer it points at is still active. False also when it no longer exists. */
	targetActive: boolean;
}
