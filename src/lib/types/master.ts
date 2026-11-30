import type { EntityStatus } from './common';

/** One bank account of a supplier — row of `dbo.mSupplier_Rekening`. */
export interface SupplierBankAccount {
	/** `SupplierID2` (stringified). Empty string = a new, unsaved row. */
	id: string;
	bank: string;
	accountNo: string;
	accountName: string;
	/** `StatusDefault` — exactly one active account is the default. */
	isDefault: boolean;
	status: EntityStatus;
}

/**
 * Supplier master — backed by `dbo.mSupplier` (+ `dbo.mSupplier_Rekening` for
 * bank accounts). `id` is the numeric `SupplierID`; there is no separate code
 * column (`SupplierID_x` is a mostly-empty legacy field kept as `legacyCode`).
 */
export interface Supplier {
	id: string;
	name: string;
	address: string;
	city: string;
	postalCode: string;
	phone: string;
	email: string;
	npwp: string;
	npwpName: string;
	topDays: number;
	taxAddress: string;
	taxCity: string;
	billingAddress: string;
	billingCity: string;
	pic1: string;
	pic2: string;
	hp1: string;
	hp2: string;
	notes: string;
	supplierType: string;
	/** `SupplierID_x` — legacy external code, usually blank. */
	legacyCode: string;
	status: EntityStatus;
	/** Default bank account, denormalised for the list grid. */
	defaultBank: string;
	defaultBankAccountNo: string;
	defaultBankAccountName: string;
	/** `MAX(tAP.TglFaktur)` — last AP transaction date, or null. List grid only. */
	lastActive: string | null;
	/** Populated only by `getSupplierById` (detail/edit), never in the list. */
	bankAccounts: SupplierBankAccount[];
}

/** One delivery address of a customer — row of `dbo.mCustomer_Delivery`. */
export interface CustomerDeliveryAddress {
	/** `DeliveryID` (stringified). Empty string = a new, unsaved row. */
	id: string;
	address: string;
	city: string;
	postalCode: string;
	pic: string;
	phone: string;
	/** `FlagDefault` — exactly one active address is the default. */
	isDefault: boolean;
	status: EntityStatus;
	/** Already used by a sales order — can be deactivated but not deleted. */
	inUse?: boolean;
}

/**
 * Customer master — backed by `dbo.mCustomer` (+ `dbo.mCustomer_Delivery`). `id` is the
 * numeric `CustID`; there is no separate code column. `TipeCustomer` is always 'B2B' and
 * never surfaces in the UI.
 *
 * The `*Name` fields are resolved by joining the lookup views in the list/detail query —
 * display only, never written back.
 */
export interface Customer {
	id: string;
	name: string;
	/** `BentukUsaha` — stored as text, not an id. */
	businessType: string;
	channelId: string;
	channelName: string;
	/** `IsParent` — a head office. When false, `parentId` points at the one it belongs to. */
	isParent: boolean;
	parentId: string;
	parentName: string;
	address: string;
	city: string;
	postalCode: string;
	phone: string;
	fax: string;
	email: string;
	mobile: string;
	priceTypeId: string;
	priceTypeName: string;
	marketId: string;
	marketName: string;
	/** 'A', 'B', or empty. */
	grade: string;
	topDays: number;
	/** `DueDateControl` — labelled "TOP Kontrol". */
	topControl: boolean;
	/** `LimitControl` — labelled "Limit Kontrol". */
	limitControl: boolean;
	/** `LimitKredit`. */
	creditLimit: number;
	/** `JamTerimaBarang`, formatted `HH:MM - HH:MM`. */
	receivingHours: string;
	preInvoice: boolean;
	/** `RangkapSJ` — 1..5. */
	deliveryNoteCopies: number;
	minOrder: number;
	salesmanId: string;
	salesmanName: string;
	/** `TanggalJoint` as YYYY-MM-DD, or null. */
	joinDate: string | null;
	status: EntityStatus;
	/** Populated only by `getCustomerById` (detail/edit), never in the list. */
	deliveryAddresses: CustomerDeliveryAddress[];
	/** Detail only: branches whose `ParentID` is this customer. */
	branchCount: number;
	/** Detail only: Control Produk + Special Price rows this customer holds. */
	productRuleCount: number;
}

/**
 * Master Pricing: a Tipe Harga or a Market List. Both are rows of the legacy lookup table
 * `dbo.mTabelSetup`, told apart by `JenisDokumen` ('CUSTOMER PRICE' / 'MARKET LIST'); `id` is
 * the `UrutID` that `mCustomer.CustPriceID` / `mCustomer.MarketID` point at.
 */
export interface PricingGroup {
	id: string;
	/** `Keterangan`. */
	name: string;
	/** `NamaAlias` — used by Tipe Harga only; always empty for a Market List. */
	alias: string;
	status: EntityStatus;
	/** Customers whose `CustPriceID` / `MarketID` is this row. */
	customerCount: number;
	/** Product rows under it: `mCustomer_Price` for a Tipe Harga, `mMarket_List` for a Market List. */
	productCount: number;
	/** `UserCreated` as the server's wall-clock `YYYY-MM-DD HH:MM`, or ''. */
	createdAt: string;
	/**
	 * `UserName` — who last saved it. `mTabelSetup` keeps a single user column, overwritten on
	 * every save, so there is no separate creator to show.
	 */
	updatedBy: string;
	/** `UserUpdated`, same format as `createdAt`, or ''. */
	updatedAt: string;
}

/**
 * One scheduled price of a Tipe Harga — row of `dbo.mCustomer_Price_Upload`. A product can hold
 * several, with overlapping periods: on a given date the one entered last (highest `UrutID`)
 * is the price. A daily job copies that into `mCustomer_Price` and sets `FlagProses`.
 */
export interface PriceTypePrice {
	/** `UrutID` (stringified). */
	id: string;
	productId: string;
	productName: string;
	unit: string;
	/** `HargaJual`, numeric(15,0). */
	price: number;
	/** YYYY-MM-DD, inclusive. */
	startDate: string;
	endDate: string;
	note: string;
	/** A row entered later for the same product covers some of this period, so it wins there. */
	superseded: boolean;
	/** `UserName` — who entered the row. */
	createdBy: string;
	/** `UserCreated` as the server's wall-clock `YYYY-MM-DD HH:MM`, or ''. */
	createdAt: string;
	/** `UserUpdate` — who last edited it, or '' when never edited. */
	updatedBy: string;
	/** `Updated`, same format as `createdAt`, or ''. */
	updatedAt: string;
}

/**
 * One product of a Market List — row of `dbo.mMarket_List` (key: MarketID + ProdukID). Only
 * active rows count: the legacy price-list functions read `StatusAktif = 1`.
 */
export interface MarketListProduct {
	/** `ProdukID` — unique within the Market List, so it doubles as the row id. */
	id: string;
	productName: string;
	unit: string;
	/** `ProdukLevel2` name, e.g. Hortikultura / Groceries. */
	category: string;
	/** `StatusAktif` of the row. */
	active: boolean;
	/** The product itself is still active in `mInventory`. */
	productActive: boolean;
	/** `UserCreated` as the server's wall-clock `YYYY-MM-DD HH:MM`, or ''. */
	createdAt: string;
	/** `UserName` — the table's only user column, overwritten on every save. */
	updatedBy: string;
	/** `UserUpdated`, same format as `createdAt`, or ''. */
	updatedAt: string;
}

export interface Division {
	id: string;
	code: string;
	name: string;
	status: EntityStatus;
	createdAt: string;
	/** Sub Modul switched on in this Divisi's menu template — only the Divisi grid fills it. */
	menuCount?: number;
}

export type ProductCategory =
	| 'Bahan Baku'
	| 'Barang Jadi'
	| 'Barang Jadi (TOP)'
	| 'Barang Non Dagang'
	| 'WIP'
	| 'List BOM'
	| 'Komoditi'
	| 'Satuan'
	| 'Mapping Produk Platform';

/** A `value`/`label` pair for a dropdown — Komoditi, Satuan, Level-1/2/3 lookups. */
export type LookupOption = {
	value: string;
	label: string;
};

/** The lookup options the Bahan Baku/WIP/Barang Jadi/Non Dagang Add/Edit dialog's dropdowns need. */
export interface InventoryFormOptions {
	komoditi: LookupOption[];
	satuan: LookupOption[];
	level1: LookupOption[];
	level2: LookupOption[];
	level3: LookupOption[];
}

/**
 * Produk/Inventory master — backed by `dbo.mInventory`. Backs four of the Produk page's tabs
 * (Bahan Baku, Barang WIP, Barang Jadi, Barang Non Dagang), told apart by `TipeBarang`.
 */
export interface InventoryItem {
	/** `ProdukID`. */
	id: string;
	/** `NamaBarang`. */
	name: string;
	/** `ExternalName`. */
	externalName: string;
	/** `StatusAktif`. */
	active: boolean;
	/** `ProdukLevel1`. */
	level1: string;
	level1Name: string;
	/** `ProdukLevel2`. */
	level2: string;
	level2Name: string;
	/** `ProdukLevel3`. */
	level3: string;
	level3Name: string;
	satuanId: string;
	satuanName: string;
	/** `Berat` — weight in Kg. */
	berat: number;
	/** `Volume` — in cm^3. */
	volume: number;
	/** `PctToleransi` — % Toleransi Loss. */
	pctToleransi: number;
	/** `BufferStokLevel` — % Buffer. */
	bufferStokLevel: number;
	/** `MinStok`. */
	minStok: number;
	/** `MaxStok`. */
	maxStok: number;
	/** `IsKelipatanMinBeli` — Flag Kelipatan Beli. */
	isKelipatanMinBeli: boolean;
	minBeli: number;
	komoditiId: string;
	komoditiName: string;
	/** `StatusAsparindo`. */
	statusAsparindo: boolean;
	/** `StatusKonsinyasi`. */
	statusKonsinyasi: boolean;
	/** `MinOrder`. */
	minOrder: number;
	/** `FlagKelipatanOrder`. */
	flagKelipatanOrder: boolean;
	/** `TOPDays`. */
	topDays: number;
	/** `FlagHPP` — 'HPP-1' | 'HPP-2' | ''. */
	flagHPP: string;
	/** `TipeBarang`: 1 Bahan Baku, 2 Barang WIP, 3 Barang Jadi, 4 Barang Non Dagang. */
	tipeBarang: number;
	tipeBarangName: string;
}

/** Form payload for creating/updating an `mInventory` row — see `inventory-form-dialog.svelte`. */
export interface InventoryWrite {
	tipeBarang: number;
	name: string;
	externalName: string;
	komoditiId: string;
	satuanId: string;
	level1: string;
	level2: string;
	level3: string;
	active: boolean;
	berat: number;
	volume: number;
	pctToleransi: number;
	bufferStokLevel: number;
	minStok: number;
	maxStok: number;
	minBeli: number;
	isKelipatanMinBeli: boolean;
	statusAsparindo: boolean;
	statusKonsinyasi: boolean;
	minOrder: number;
	flagKelipatanOrder: boolean;
	topDays: number;
	flagHPP: string;
}

/**
 * Komoditi tab of the Produk page — a row of `dbo.mTabelSetup` where
 * `JenisDokumen = 'KOMODITI'` (inactive rows included, unlike `view_mKomoditi`).
 */
export interface KomoditiItem {
	/** `UrutID`. */
	id: string;
	/** `Keterangan`. */
	name: string;
	/** `LinePrint` — shown as "Line Produksi" (e.g. `2G`, `5`). */
	lineProduksi: string;
	kontrolStok: boolean;
	/** `KontrolBeli`. */
	kontrolBeli: boolean;
	/** `PctToleransi` — % Tol. Loss Production. */
	pctToleransi: number;
	/** `PctToleransiPO` — % Tol. PO. */
	pctToleransiPO: number;
	active: boolean;
	/** Count of `dbo.mKomoditi_Kemasan` rows for this komoditi. */
	jmlKemasan: number;
}

/** Form payload for creating/updating a Komoditi — see `komoditi-form-dialog.svelte`. */
export interface KomoditiWrite {
	name: string;
	lineProduksi: string;
	kontrolStok: boolean;
	kontrolBeli: boolean;
	pctToleransi: number;
	pctToleransiPO: number;
	active: boolean;
}

/** Satuan tab of the Produk page — a row of `dbo.view_mSatuan` (`mTabelSetup`, `JenisDokumen = 'SATUAN'`). */
export interface SatuanItem {
	/** `SatuanID` (= `mTabelSetup.UrutID`). */
	id: string;
	/** `Keterangan`. */
	name: string;
	active: boolean;
	/** Who last saved it — `mTabelSetup` keeps a single user column. */
	userName: string;
	/** Already formatted, `08-Jun-2021 14:52`. */
	userCreated: string;
	/** Already formatted, `08-Jun-2021 14:52`. */
	userUpdated: string;
}

/** Form payload for creating/updating a Satuan — see `satuan-form-dialog.svelte`. */
export interface SatuanWrite {
	name: string;
	active: boolean;
}

/** Mapping Produk Platform tab — a row of `dbo.mInventory_Platform` joined to `mInventory`. */
export interface MappingPlatformItem {
	/** `ProdukIDPlatform` — ID. Produk Eksternal#, typed in by the user (PK, not an identity). */
	id: string;
	/** `NamaProdukPlatform` — Nama Produk External. */
	name: string;
	/** `NamaSatuan` — Nama Satuan Internal, stored as text. */
	namaSatuan: string;
	berat: number;
	/** `Link_ProdukID` — ID. Produk Internal#. */
	produkId: string;
	/** `mInventory.NamaBarang` — Nama Produk Internal. */
	namaBarang: string;
}

/** Form payload for creating/updating a mapping — see `mapping-platform-form-dialog.svelte`. */
export interface MappingPlatformWrite {
	id: string;
	name: string;
	produkId: string;
}

/** One "Nama Produk Internal" choice: an active finished good with its satuan and komoditi. */
export interface ProdukInternalOption {
	/** `ProdukID` — shown as Kode Produk. */
	value: string;
	namaBarang: string;
	namaSatuan: string;
	namaKomoditi: string;
}

/** Barang Jadi (TOP) tab — `TipeBarang = 3 AND StatusAktif = 1`, narrower columns. */
/** Salesman tab — a row of `dbo.mPegawai` where `DeptID = 'SALES'` (inactive rows included). */
export interface SalesmanItem {
	/** `PegawaiID`. */
	id: string;
	/** `NamaPegawai`. */
	name: string;
	address: string;
	city: string;
	/** `GroupID_Sales` → `mTabelSetup` (`GROUP SALESMAN`). */
	groupId: string;
	groupName: string;
	/** `KODE_SALES` — the "Mapping Nama Sales" pick from `view_mSalesman_Mapping`. */
	kodeSales: string;
	/** That mapping's `NAMA`, for display. */
	mappingName: string;
	/** `Link_UserName` → `aspnet_Users.UserName`. */
	linkUserName: string;
	active: boolean;
	userCreate: string;
	/** Already formatted, `08-Jun-2021 14:52`. */
	created: string;
	userUpdate: string;
	/** Already formatted, `08-Jun-2021 14:52`. */
	updated: string;
}

/** Form payload for creating/updating a salesman — see `salesman-form-dialog.svelte`. */
export interface SalesmanWrite {
	name: string;
	address: string;
	city: string;
	groupId: string;
	linkUserName: string;
	kodeSales: string;
	active: boolean;
}

/** Choices for the salesman form's Group, Link User Name and Mapping Nama Sales fields. */
export interface SalesmanFormOptions {
	groups: { value: string; label: string }[];
	/** `aspnet_Users`. */
	users: { userName: string }[];
	/** `view_mSalesman_Mapping`. */
	mappings: { kodeSales: string; nama: string; alamat: string }[];
}

/** Group Salesman tab — `mTabelSetup` where `JenisDokumen = 'GROUP SALESMAN'`. */
export interface SalesmanGroupItem {
	/** `UrutID` (= `mPegawai.GroupID_Sales`). */
	id: string;
	/** `Keterangan`. */
	name: string;
	active: boolean;
	/** `UserName` — who last saved it. */
	userName: string;
	/** Already formatted, `08-Jun-2021 14:52`. */
	userCreated: string;
	/** Already formatted, `08-Jun-2021 14:52`. */
	userUpdated: string;
}

/** Form payload for creating/updating a salesman group. */
export interface SalesmanGroupWrite {
	name: string;
	active: boolean;
}

/** Kode Pos master — a row of `dbo.mKodePOS` (~81k rows). Edit only: no create, no delete. */
export interface KodePosItem {
	/** `LineID`. */
	id: string;
	kodePos: string;
	kelurahan: string;
	kecamatan: string;
	kabupaten: string;
	provinsi: string;
	coverage: boolean;
}

export type KodePosWrite = Omit<KodePosItem, 'id'>;

/**
 * Disclaimer (Noted) — the two disclaimer lines of one channel: `mTabelSetup` where
 * `JenisDokumen = 'CHANNEL'`. Edit only, and only the two disclaimer texts.
 */
export interface DisclaimerItem {
	/** `UrutID`. */
	id: string;
	/** `Keterangan` — the channel name; read-only here. */
	name: string;
	disclaimer1: string;
	disclaimer2: string;
}

/**
 * A simple named lookup row of `mTabelSetup` (one `JenisDokumen`): Rekap Order, Bentuk Usaha,
 * Jenis Order/Dept. `parentId` is set only for Jenis Order (its Bentuk Usaha, `LinkParentID`).
 */
export interface SetupItem {
	/** `UrutID`. */
	id: string;
	/** `Keterangan`. */
	name: string;
	active: boolean;
	parentId: string;
	/** `UserName` — who last saved it. */
	userName: string;
	/** Already formatted, `08-Jun-2021 14:52`. */
	userCreated: string;
	/** Already formatted, `08-Jun-2021 14:52`. */
	userUpdated: string;
}

export interface SetupWrite {
	name: string;
	active: boolean;
}

export interface FinishedGoodsTopItem {
	/** `ProdukID`. */
	id: string;
	/** `NamaBarang`. */
	name: string;
	/** `TOPDays`. */
	topDays: number | null;
	level1Name: string;
	level2Name: string;
	level3Name: string;
}

/**
 * One row of `dbo.sp_Retrieve_BOM` — the List BOM tab. One row per (finished product,
 * material) pair: `produkId`/`namaBarang` is the finished good (`TipeBarang = 3`, active
 * only); `materialId`/`namaBarangMaterial` is its component, already "unrolled" one level by
 * the SP when the direct material is itself a WIP with its own BOM. `notes` carries the SP's
 * own validation flags (level or unit mismatches between product and material), or null.
 */
export interface BomItem {
	bomId: string;
	produkId: string;
	namaBarang: string;
	level1: string;
	satuan: string;
	berat: number;
	materialId: string;
	namaBarangMaterial: string;
	level1Material: string;
	satuanMaterial: string;
	qty: number;
	notes: string | null;
}

/** One row of `dbo.mCustomer_Produk` — order rules a head office sets for a product. */
export interface CustomerProductControl {
	/** `LineID` (stringified). Empty string = a new, unsaved row. */
	id: string;
	productId: string;
	productName: string;
	minOrder: number;
	orderMultiple: number;
	useOrderMultiple: boolean;
	active: boolean;
}

/**
 * One row of `dbo.mCustomer_SpecialPrice`. A product may hold several rows with different
 * periods, so the list is always read as of a date.
 */
export interface CustomerSpecialPrice {
	/** `UrutID` (stringified). Empty string = a new, unsaved row. */
	id: string;
	productId: string;
	productName: string;
	price: number;
	/** YYYY-MM-DD. */
	startDate: string;
	endDate: string;
	note: string;
	/** True when another row covers the same product on the date being viewed. */
	overlapping: boolean;
}

/**
 * One row of `dbo.TF_Get_MarketPriceList_Cust(@CustParent, @CustPrice, @MarketID, @Tanggal)`.
 *
 * Read-only: it is derived, combining the market's product list, the customer's price type
 * and the head office's product control. `mMarket_List` on its own carries no price at all.
 */
export interface MarketPriceListItem {
	productId: string;
	productName: string;
	unit: string;
	price: number;
	minOrder: number;
	orderMultiple: number;
	useOrderMultiple: boolean;
	/** YYYY-MM-DD. */
	startDate: string;
	endDate: string;
}
