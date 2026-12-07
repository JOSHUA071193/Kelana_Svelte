import type { MasterFieldMeta, MasterOption } from '$lib/master/types';

/**
 * Simple masters migrated from Code On Time. Each entry is read off the old controller XML
 * (MyTrading/controllers/<name>.xml): table, fields, the `New`/`Update` SQL rules (defaults and
 * audit columns), the `_Converter` rules (upper-case), and the custom Delete action where one
 * exists (Gudang: switch off rather than delete).
 *
 * Table and column names here are trusted constants — never take them from a request.
 */

export interface MasterField extends MasterFieldMeta {
	column: string;
	/** Must be unique within the member (for a code column next to an identity key). */
	unique?: boolean;
	/**
	 * A select filled from another master of the same member (trusted identifiers), e.g. the
	 * salesman's Divisi and Supervisor. The grid shows the label in place of the code.
	 */
	lookup?: { table: string; value: string; label: string };
	/** An empty value is stored as NULL (optional lookups whose old rows hold NULL). */
	nullable?: boolean;
}

export interface MasterKey {
	column: string;
	name: string;
	label: string;
	/** manual: typed by the user · auto: typed or generated from `autoPrefix` · identity: by SQL Server. */
	kind: 'manual' | 'auto' | 'identity';
	length?: number;
	autoPrefix?: string;
	/** Shown in the grid (identity keys usually aren't). */
	grid?: boolean;
}

export interface MasterAudit {
	createUser?: string;
	createDate?: string;
	editUser?: string;
	editDate?: string;
	deleteUser?: string;
	deleteDate?: string;
}

export interface MasterDef {
	id: string;
	title: string;
	/** Old controller, for reference. */
	cot: string;
	table: string;
	/** Scopes every read and write to the user's member. Omit for global tables (Mata Uang). */
	memberColumn?: string;
	key: MasterKey;
	fields: MasterField[];
	/** Fixed condition this master is a slice of, e.g. `AccountTipe = 'CC'` (trusted SQL). */
	where?: string;
	/** Columns written on insert only, e.g. the slice's AccountTipe. */
	insertFixed?: Record<string, string | number | boolean>;
	audit: MasterAudit;
	/** Delete sets this column to 0 instead of deleting the row. */
	activeColumn?: string;
	orderBy: string;
	/**
	 * Tables that point at this key without a foreign key (the old database declares none). A hard
	 * delete is refused while any of them still uses the key — deleting Divisi CAMPURAN would
	 * otherwise drop all 771 products out of the Barang grid. Counted within the member.
	 */
	usedBy?: { table: string; column: string; label: string; global?: boolean }[];
}

export interface MasterPageDef {
	path: string;
	title: string;
	/** Several grids: side by side (`flow="NewColumn"` in COT) or stacked (`NewRow`). */
	layout?: 'columns' | 'rows';
	tabs: MasterDef[];
}

const AUDIT_EDIT: MasterAudit = { createUser: 'UserCreate', createDate: 'DateCreate', editUser: 'UserEdit', editDate: 'DateEdit' };
const AUDIT_FULL: MasterAudit = { ...AUDIT_EDIT, deleteUser: 'UserDelete', deleteDate: 'DateDelete' };

const aktif = (column = 'StatusAktif', label = 'Status Aktif'): MasterField => ({
	name: 'aktif',
	column,
	label,
	type: 'bool',
	default: true
});

const text = (name: string, column: string, label: string, length: number, extra: Partial<MasterField> = {}): MasterField => ({
	name,
	column,
	label,
	type: 'text',
	length,
	required: true,
	uppercase: true,
	...extra
});

/** A code + name lookup table — most of Sales › Master. */
function codeName(o: {
	id: string;
	title: string;
	cot: string;
	table: string;
	code: [column: string, label: string, length: number];
	name: [column: string, label: string, length: number];
	audit?: MasterAudit;
	usedBy?: MasterDef['usedBy'];
}): MasterDef {
	return {
		id: o.id,
		title: o.title,
		cot: o.cot,
		table: o.table,
		memberColumn: 'MemberID',
		key: { column: o.code[0], name: 'kode', label: o.code[1], kind: 'manual', length: o.code[2] },
		fields: [text('nama', o.name[0], o.name[1], o.name[2])],
		audit: o.audit ?? AUDIT_FULL,
		orderBy: `[${o.code[0]}]`,
		usedBy: o.usedBy
	};
}

/** Options whose code is also their label (COT item lists like REGULER / KANVAS). */
const opts = (...values: string[]): MasterOption[] => values.map((value) => ({ value, label: value }));

/** A customer attribute (segment, tipe, group, area, tipe harga) is used by mCustomer. */
const customerCol = (column: string) => [{ table: 'mCustomer', column, label: 'customer' }];

const TIPE_GUDANG: MasterOption[] = [
	{ value: 'BAIK-BJ', label: 'BAIK - BARANG JADI' },
	{ value: 'RETUR-BJ', label: 'RETUR - BARANG JADI' },
	{ value: 'RUSAK-BJ', label: 'RUSAK - BARANG JADI' },
	{ value: 'BAIK-BB', label: 'BAIK - BAHAN BAKU' },
	{ value: 'RUSAK-BB', label: 'RUSAK - BAHAN BAKU' },
	{ value: 'BAIK-BK', label: 'BAIK - BAHAN KEMASAN' },
	{ value: 'RUSAK-BK', label: 'RUSAK - BAHAN KEMASAN' }
];

/** Prinsipal (mPrinsipal1): the same table on Purchase › Master (Purchase113) and Inventory › Master (Inventory113). */
const PRINSIPAL: MasterDef = {
	id: 'prinsipal',
	title: 'Prinsipal',
	cot: 'mPrinsipal1',
	table: 'mPrinsipal',
	memberColumn: 'MemberID',
	key: { column: 'PrinsipalID', name: 'kode', label: 'Prinsipal ID', kind: 'manual', length: 25 },
	fields: [
		text('nama', 'NamaPrinsipal', 'Nama Prinsipal', 100),
		text('kodePo', 'KodePO', 'Kode untuk No. PO', 10),
		aktif()
	],
	audit: AUDIT_FULL,
	activeColumn: 'StatusAktif',
	orderBy: '[PrinsipalID]'
};

/** Cost Center / Cash Flow: slices of mAccount by AccountTipe. */
function account(tipe: 'CC' | 'CF', title: string, cot: string): MasterDef {
	return {
		id: tipe.toLowerCase(),
		title,
		cot,
		table: 'mAccount',
		memberColumn: 'MemberID',
		key: { column: 'AccountID', name: 'accountId', label: 'Account#', kind: 'identity' },
		fields: [
			text('kode', 'AccountNo', `Kode ${tipe}`, 25, { unique: true }),
			text('nama', 'AccountName', `Nama ${tipe}`, 250),
			aktif('StatusAktif', 'Aktif')
		],
		where: `[AccountTipe] = '${tipe}'`,
		insertFixed: { AccountTipe: tipe },
		audit: { createUser: 'CreatedUser', createDate: 'CreatedDate', editUser: 'UpdatedUser', editDate: 'UpdatedDate' },
		activeColumn: 'StatusAktif',
		orderBy: '[AccountNo]'
	};
}

export const MASTER_PAGES: MasterPageDef[] = [
	// --- Inventory › Master ---------------------------------------------------------------
	{
		path: '/inventory/master/gudang',
		title: 'Gudang',
		tabs: [
			{
				id: 'gudang',
				title: 'Gudang',
				cot: 'mGudang1',
				table: 'mGudang',
				memberColumn: 'MemberID',
				key: { column: 'GudangID', name: 'kode', label: 'Gudang ID', kind: 'auto', length: 25, autoPrefix: 'G0' },
				fields: [
					text('nama', 'NamaGudang', 'Nama Gudang', 50),
					{ name: 'tipe', column: 'TipeGudang', label: 'Tipe Gudang', type: 'select', required: true, options: TIPE_GUDANG, default: 'BAIK-BJ' },
					aktif()
				],
				audit: AUDIT_FULL,
				activeColumn: 'StatusAktif',
				orderBy: '[GudangID]'
			}
		]
	},
	{
		path: '/purchase/master/prinsipal',
		title: 'Prinsipal',
		tabs: [PRINSIPAL]
	},
	{
		path: '/inventory/master/prinsipal',
		title: 'Prinsipal',
		tabs: [PRINSIPAL]
	},
	{
		path: '/inventory/master/ekspedisi',
		title: 'Ekspedisi',
		tabs: [
			{
				id: 'ekspedisi',
				title: 'Ekspedisi',
				cot: 'mEkspedisi1',
				table: 'mEkspedisi',
				memberColumn: 'MemberID',
				key: { column: 'EkspedisiID', name: 'ekspedisiId', label: 'Ekspedisi#', kind: 'identity', grid: true },
				fields: [text('nama', 'NamaEkspedisi', 'Nama Ekspedisi', 150), aktif()],
				audit: AUDIT_EDIT,
				activeColumn: 'StatusAktif',
				orderBy: '[NamaEkspedisi]'
			}
		]
	},

	// --- Sales › Master -------------------------------------------------------------------
	{
		path: '/sales/master/group-barang',
		title: 'Group Barang & Divisi',
		// mGroupBarang0: DIVISI (NewRow) with GROUP BARANG beside it (NewColumn).
		layout: 'columns',
		tabs: [
			codeName({
				id: 'divisi',
				title: 'Divisi',
				cot: 'mDivisi1',
				table: 'mDivisi',
				code: ['DivisiID', 'Divisi ID', 25],
				name: ['NamaDivisi', 'Nama Divisi', 100],
				audit: AUDIT_EDIT,
				usedBy: [
					{ table: 'mProduk', column: 'DivisiID', label: 'barang' },
					{ table: 'mSalesman', column: 'DivisiID', label: 'salesman' },
					{ table: 'tSalesOrder1', column: 'DivisiID', label: 'Sales Order' },
					{ table: 'tPurchaseOrder1', column: 'DivisiID', label: 'Purchase Order' },
					{ table: 'tSJ1', column: 'DivisiID', label: 'Surat Jalan' },
					{ table: 'tStok1', column: 'DivisiID', label: 'transaksi stok' }
				]
			}),
			{
				id: 'group',
				title: 'Group Barang',
				cot: 'mGroupBarang1',
				table: 'mProdukGroup',
				memberColumn: 'MemberID',
				key: { column: 'ProdukGroup', name: 'kode', label: 'Produk Group', kind: 'manual', length: 50 },
				fields: [],
				audit: { createUser: 'UserCreate', createDate: 'DateCreate', editUser: 'UserUpdate', editDate: 'DateUpdate' },
				orderBy: '[ProdukGroup]',
				usedBy: [{ table: 'mProduk', column: 'ProdukGroup', label: 'barang' }]
			}
		]
	},
	{
		path: '/sales/master/supervisor',
		title: 'Supervisor',
		tabs: [
			{
				...codeName({
					id: 'supervisor',
					title: 'Supervisor',
					cot: 'mSupervisor1',
					table: 'mSupervisor',
					code: ['SupervisorID', 'Supervisor ID', 25],
					name: ['NamaSupervisor', 'Nama Supervisor', 100]
				}),
				fields: [text('nama', 'NamaSupervisor', 'Nama Supervisor', 100), aktif()],
				// Old `New` rule: every supervisor starts with PIN 123456 for the mobile app.
				insertFixed: { PasswordMobile: '123456' },
				activeColumn: 'StatusAktif'
			}
		]
	},
	{
		// COT Sales111 (mSalesman0): SALESMAN and TEKNISI side by side (Kolektor/Sopir are defined
		// in the old page but not placed on it).
		path: '/sales/master/salesman',
		title: 'Salesman & Teknisi',
		layout: 'columns',
		tabs: [
			{
				id: 'salesman',
				title: 'Salesman',
				cot: 'mSalesman1',
				table: 'mSalesman',
				memberColumn: 'MemberID',
				// Old `New` rule: 'S0' + (highest number after 'S0' + 1), over the whole table.
				key: { column: 'SalesmanID', name: 'kode', label: 'Salesman ID', kind: 'auto', length: 25, autoPrefix: 'S0' },
				fields: [
					text('nama', 'NamaSalesman', 'Nama Salesman', 100),
					{ name: 'tipe', column: 'TipeSalesman', label: 'Tipe Salesman', type: 'select', required: true, default: 'REGULER', options: opts('REGULER', 'KANVAS', 'MOTORIS') },
					{ name: 'supervisor', column: 'SupervisorID', label: 'Supervisor', type: 'select', nullable: true, lookup: { table: 'mSupervisor', value: 'SupervisorID', label: 'NamaSupervisor' } },
					{ name: 'divisi', column: 'DivisiID', label: 'Divisi', type: 'select', required: true, defaultFirst: true, lookup: { table: 'mDivisi', value: 'DivisiID', label: 'NamaDivisi' } },
					{ name: 'mobile', column: 'TipeMobile', label: 'Tipe Mobile', type: 'select', required: true, default: 'OFFLINE', options: opts('OFFLINE', 'MOBILE') },
					// Hidden on create (starts as 123456, like the old rule); typed as a password on edit.
					{ name: 'pin', column: 'PasswordMobile', label: 'Pin Mobile', type: 'password', length: 25, grid: false, createForm: false, default: '123456' },
					{ ...aktif('StatusAktif', 'Aktif'), createForm: false }
				],
				audit: AUDIT_FULL,
				// Salesmen are referenced by SO, SJ, AR and the customer links: switched off, never deleted.
				activeColumn: 'StatusAktif',
				orderBy: '[SalesmanID]'
			},
			{
				id: 'teknisi',
				title: 'Teknisi',
				cot: 'mTeknisi',
				table: 'mTeknisi',
				memberColumn: 'MemberID',
				key: { column: 'TeknisiID', name: 'kode', label: 'Teknisi ID', kind: 'auto', length: 25, autoPrefix: 'T0' },
				fields: [
					text('nama', 'NamaTeknisi', 'Nama Teknisi', 150),
					{ name: 'telp', column: 'NoTelp', label: 'No Telp', type: 'text', length: 25 },
					// The old create form leaves StatusAktif NULL; a new teknisi starts active here.
					{ ...aktif(), createForm: false }
				],
				audit: AUDIT_FULL,
				// The old page's "Non Aktif" action.
				activeColumn: 'StatusAktif',
				orderBy: '[TeknisiID]'
			}
		]
	},
	{
		path: '/sales/master/tipe-harga',
		title: 'Tipe Harga Jual',
		tabs: [
			codeName({
				id: 'tipe-harga',
				title: 'Tipe Harga',
				cot: 'mTipeHarga1',
				table: 'mTipeHarga',
				code: ['TipeHarga', 'Tipe Harga', 1],
				name: ['NamaTipeHarga', 'Nama Tipe Harga', 50],
				usedBy: customerCol('TipeHarga')
			})
		]
	},
	{
		path: '/sales/master/segment',
		title: 'Segment, Tipe & Group',
		// mSegment0 stacks GROUP, TIPE, SEGMENT (each NewRow), in that order.
		layout: 'rows',
		tabs: [
			codeName({ id: 'group', title: 'Group', cot: 'mGroup1', table: 'mCustGroup', code: ['CustGroup', 'Group ID', 25], name: ['NamaCustGroup', 'Nama Group', 100], usedBy: customerCol('CustGroup') }),
			codeName({ id: 'tipe', title: 'Tipe', cot: 'mTipe1', table: 'mCustTipe', code: ['CustTipe', 'Tipe Customer', 25], name: ['NamaCustTipe', 'Nama Tipe', 100], usedBy: customerCol('CustTipe') }),
			codeName({ id: 'segment', title: 'Segment', cot: 'mSegment1', table: 'mCustSegment', code: ['CustSegment', 'Segment Customer', 25], name: ['NamaCustSegment', 'Nama Segment', 100], usedBy: customerCol('CustSegment') })
		]
	},
	{
		path: '/sales/master/area',
		title: 'Area Penjualan & Pengiriman',
		// mAreaPenjualan0: AREA PENJUALAN (NewRow) with AREA PENGIRIMAN beside it (NewColumn).
		layout: 'columns',
		tabs: [
			codeName({ id: 'sales', title: 'Area Penjualan', cot: 'mAreaPenjualan1', table: 'mAreaSales', code: ['AreaSales', 'Area Sales', 25], name: ['NamaAreaSales', 'Nama Area Sales', 100], usedBy: customerCol('AreaSales') }),
			codeName({ id: 'kirim', title: 'Area Pengiriman', cot: 'mAreaPengiriman1', table: 'mAreaKirim', code: ['AreaKirim', 'Area Kirim', 25], name: ['NamaAreaKirim', 'Nama Area Kirim', 100], usedBy: customerCol('AreaKirim') })
		]
	},

	// --- General Ledger › Master ----------------------------------------------------------
	{ path: '/gl/master/cost-center', title: 'Daftar Cost Center', tabs: [account('CC', 'Cost Center', 'mCC1')] },
	{ path: '/gl/master/cash-flow', title: 'Daftar Cash Flow', tabs: [account('CF', 'Cash Flow', 'mCF1')] },
	{
		path: '/gl/master/mata-uang',
		title: 'Daftar Mata Uang',
		tabs: [
			{
				id: 'mata-uang',
				title: 'Mata Uang',
				cot: 'mCurrency',
				table: 'mCurrency',
				key: { column: 'CurrID', name: 'kode', label: 'Curr. ID', kind: 'manual', length: 6 },
				fields: [
					text('nama', 'NamaCurrency', 'Nama Currency', 25),
					{ name: 'default', column: 'DefaultCurrency', label: 'Default', type: 'bool', default: false }
				],
				audit: {},
				orderBy: '[DefaultCurrency] DESC, [CurrID]',
				// mCurrency is global, so its users are counted across all members.
				usedBy: [
					{ table: 'mProduk', column: 'CurrID', label: 'barang', global: true },
					{ table: 'tSalesOrder1', column: 'CurrID', label: 'Sales Order', global: true },
					{ table: 'tPurchaseOrder1', column: 'CurrID', label: 'Purchase Order', global: true },
					{ table: 'tAR_TRANS', column: 'CurrID', label: 'transaksi AR', global: true },
					{ table: 'tAP_TRANS', column: 'CurrID', label: 'transaksi AP', global: true }
				]
			}
		]
	},

	// --- Mobile App -----------------------------------------------------------------------
	{
		path: '/mobile/judul-aktivitas',
		title: 'Pengaturan Judul Aktivitas',
		tabs: [
			{
				// mMobile_Dropdown1: the titles the mobile app offers per activity (Aktivitas = Visit).
				// One list for every member, as in COT. A new title starts active (COT left the hidden
				// StatusAktif empty); delete is switched off there, so Delete here switches the title off.
				id: 'judul',
				title: 'Judul',
				cot: 'mMobile_Dropdown1',
				table: 'mMobileDropdown',
				key: { column: 'ID', name: 'id', label: 'Id', kind: 'identity' },
				fields: [
					{ name: 'tipe', column: 'TipeTrans', label: 'Jenis Aktivitas', type: 'select', required: true, options: opts('Aktivitas', 'Call'), defaultFirst: true },
					text('keterangan', 'Keterangan', 'Judul Aktivitas', 250, { uppercase: false }),
					{ ...aktif('StatusAktif', 'Status Aktif'), createForm: false }
				],
				audit: { createUser: 'created_by', createDate: 'created_at', editUser: 'updated_by', editDate: 'updated_at' },
				activeColumn: 'StatusAktif',
				orderBy: '[TipeTrans], [Keterangan]'
			}
		]
	}
];

export function findMasterPage(path: string): MasterPageDef | undefined {
	return MASTER_PAGES.find((p) => p.path === path);
}
