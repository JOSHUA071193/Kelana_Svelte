import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { Barang, BarangLookups, BarangVariant } from '$lib/types/barang';
import type { PaginatedResult, PaginationParams } from '$lib/types';

/**
 * Master Barang — `dbo.mProduk` (TipeBarang 'BJ'), the old `mBarang1*` controllers.
 *
 * The list joins Divisi, Prinsipal and Supplier with INNER JOIN, as the old command did, so the
 * row count matches the old grid. (On DEMO_KELANA no BJ product lacks any of the three.)
 * mProduk is referenced by tSalesOrder2, tSJ2, tPurchaseOrder2 and tStok2, so a product is
 * never deleted here — "Hapus" switches it off.
 */

const FROM = `FROM dbo.mProduk a
	INNER JOIN dbo.mDivisi b    ON a.MemberID = b.MemberID AND a.DivisiID = b.DivisiID
	INNER JOIN dbo.mPrinsipal c ON a.MemberID = c.MemberID AND a.PrinsipalID = c.PrinsipalID
	INNER JOIN dbo.mSupplier d  ON a.MemberID = d.MemberID AND a.SupplierID = d.SupplierID`;

const BASE_WHERE = [`a.MemberID = @memberId`, `a.TipeBarang = 'BJ'`];

const COLUMN_MAP: SqlColumnMap = {
	produkId: 'a.ProdukID',
	namaProduk: 'a.NamaProduk',
	namaPrinsipal: 'c.NamaPrinsipal',
	namaDivisi: 'b.NamaDivisi',
	namaSupplier: 'd.NamaSupplier',
	produkGroup: 'a.ProdukGroup',
	satKecil: 'a.SatKecil',
	barcode: 'a.PrincipalBarcode',
	currId: 'a.CurrID',
	hargaBeli: 'a.HargaBeli',
	listPrice: 'a.ListPrice',
	hargaJualPpn: 'a.HargaJualPPN',
	aktif: "CASE WHEN ISNULL(a.StatusAktif, 0) = 1 THEN 'yes' ELSE 'no' END",
	kenaPpn: "CASE WHEN ISNULL(a.KenaPPN, 0) = 1 THEN 'yes' ELSE 'no' END"
};

/** Columns a variant may not filter or sort on (it never sees them). */
const HIDDEN_FOR: Record<BarangVariant, string[]> = {
	purchase: [],
	sales: ['currId', 'hargaBeli'],
	inventory: ['currId', 'hargaBeli', 'listPrice', 'hargaJualPpn']
};

const SEARCH = ['a.ProdukID', 'a.NamaProduk', 'c.NamaPrinsipal', 'a.ProdukGroup', 'a.PrincipalBarcode'];

const SELECT = `a.IDProduk, a.ProdukID, a.NamaProduk, a.ProdukGroup, a.ProdukSubGroup, a.KenaPPN, a.StatusAktif,
	a.DivisiID, b.NamaDivisi, a.PrinsipalID, c.NamaPrinsipal, a.SupplierID, d.NamaSupplier,
	a.PrincipalBarcode, a.keterangan, a.SatKecil, a.ListPrice, a.HargaJualPPN,
	a.tinggi, a.lebar, a.panjang, a.berat, a.MinStok, a.MaxStok, a.UmurStok, a.CurrID, a.HargaBeli`;

type Row = Record<string, unknown>;

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));

function mapRow(r: Row, variant: BarangVariant): Barang {
	const item: Barang = {
		id: String(r.IDProduk),
		produkId: s(r.ProdukID),
		namaProduk: s(r.NamaProduk),
		produkGroup: s(r.ProdukGroup),
		produkSubGroup: s(r.ProdukSubGroup),
		kenaPpn: r.KenaPPN === true,
		aktif: r.StatusAktif === true,
		divisiId: s(r.DivisiID),
		namaDivisi: s(r.NamaDivisi),
		prinsipalId: s(r.PrinsipalID),
		namaPrinsipal: s(r.NamaPrinsipal),
		supplierId: s(r.SupplierID),
		namaSupplier: s(r.NamaSupplier),
		barcode: s(r.PrincipalBarcode),
		keterangan: s(r.keterangan),
		satKecil: s(r.SatKecil),
		listPrice: variant === 'inventory' ? 0 : n(r.ListPrice),
		hargaJualPpn: variant === 'inventory' ? 0 : n(r.HargaJualPPN),
		tinggi: n(r.tinggi),
		lebar: n(r.lebar),
		panjang: n(r.panjang),
		berat: n(r.berat),
		minStok: n(r.MinStok),
		maxStok: n(r.MaxStok),
		umurStok: n(r.UmurStok)
	};
	// Buying price stays on the server unless this is the purchase menu.
	if (variant === 'purchase') {
		item.currId = s(r.CurrID);
		item.hargaBeli = n(r.HargaBeli);
	}
	return item;
}

function escapeLike(value: string): string {
	return value.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
}

function visibleMap(variant: BarangVariant): SqlColumnMap {
	const map = { ...COLUMN_MAP };
	for (const k of HIDDEN_FOR[variant]) delete map[k];
	return map;
}

function buildWhere(memberId: number, params: PaginationParams, variant: BarangVariant) {
	const map = visibleMap(variant);
	const filter = buildFilterSql(params.filters, map);
	const clauses = [...BASE_WHERE, ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	return { where: `WHERE ${clauses.join(' AND ')}`, bound, map };
}

function orderBy(map: SqlColumnMap, params: PaginationParams): string {
	// Old grid: sortExpression="ProdukID asc".
	return buildOrderBy({ map, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.ProdukID', 'a.IDProduk'] });
}

async function listPage(memberId: number, params: PaginationParams, variant: BarangVariant, page: number, pageSize: number) {
	const { where, bound, map } = buildWhere(memberId, params, variant);
	const rows = await queryWith<Row>(
		`SELECT ${SELECT}, COUNT(*) OVER() AS TotalRows ${FROM} ${where}
		 ORDER BY ${orderBy(map, params)}
		 OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	if (rows.length > 0) return { rows: rows.map((r) => mapRow(r, variant)), total: Number(rows[0].TotalRows) };
	const c = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM} ${where}`, bound);
	return { rows: [], total: Number(c[0]?.n ?? 0) };
}

async function findPage(memberId: number, params: PaginationParams, variant: BarangVariant, focusId: string, pageSize: number) {
	if (!/^\d+$/.test(focusId)) return null;
	const { where, bound, map } = buildWhere(memberId, params, variant);
	const rows = await queryWith<{ rn: number }>(
		`SELECT rn FROM (SELECT a.IDProduk, ROW_NUMBER() OVER (ORDER BY ${orderBy(map, params)}) AS rn ${FROM} ${where}) z
		 WHERE z.IDProduk = @focusId`,
		{ ...bound, focusId: Number(focusId) }
	);
	const rn = Number(rows[0]?.rn ?? 0);
	return rn > 0 ? Math.floor((rn - 1) / pageSize) + 1 : null;
}

export async function listBarang(memberId: number, params: PaginationParams, variant: BarangVariant): Promise<PaginatedResult<Barang>> {
	const pageSize = Math.min(500, Math.max(1, params.pageSize || 20));
	let page = Math.max(1, params.page || 1);
	if (params.focusId) page = (await findPage(memberId, params, variant, params.focusId, pageSize)) ?? page;
	let { rows, total } = await listPage(memberId, params, variant, page, pageSize);
	let totalPages = Math.max(1, Math.ceil(total / pageSize));
	if (rows.length === 0 && total > 0 && page > totalPages) {
		page = totalPages;
		({ rows, total } = await listPage(memberId, params, variant, page, pageSize));
		totalPages = Math.max(1, Math.ceil(total / pageSize));
	}
	return { rows, total, page, pageSize, totalPages };
}

/** Dropdown choices for the form, all scoped to the member (Mata Uang is global). */
export async function getBarangLookups(memberId: number): Promise<BarangLookups> {
	const opt = async (sql: string, params: Record<string, unknown> = { memberId }) =>
		(await queryWith<{ v: string; l: string }>(sql, params)).map((r) => ({ value: s(r.v), label: s(r.l) }));
	const [divisi, prinsipal, supplier, produkGroup, currency] = await Promise.all([
		opt(`SELECT DivisiID AS v, NamaDivisi AS l FROM dbo.mDivisi WHERE MemberID = @memberId ORDER BY DivisiID`),
		opt(`SELECT PrinsipalID AS v, NamaPrinsipal AS l FROM dbo.mPrinsipal WHERE MemberID = @memberId AND ISNULL(StatusAktif, 1) = 1 ORDER BY NamaPrinsipal`),
		opt(`SELECT SupplierID AS v, NamaSupplier AS l FROM dbo.mSupplier WHERE MemberID = @memberId ORDER BY NamaSupplier`),
		opt(`SELECT ProdukGroup AS v, ProdukGroup AS l FROM dbo.mProdukGroup WHERE MemberID = @memberId ORDER BY ProdukGroup`),
		opt(`SELECT CurrID AS v, CurrID + ' — ' + NamaCurrency AS l FROM dbo.mCurrency ORDER BY DefaultCurrency DESC, CurrID`, {})
	]);
	return { divisi, prinsipal, supplier, produkGroup, currency };
}

/** The member's PPN rate (mMember.PPN), used for Harga Jual PPN. */
export async function getPpnRate(memberId: number): Promise<number> {
	const rows = await queryWith<{ PPN: number | null }>(`SELECT PPN FROM dbo.mMember WHERE MemberID = @memberId`, { memberId });
	return Number(rows[0]?.PPN ?? 0);
}

/** The stored values an edit is checked against. */
export async function getBarangCurrent(memberId: number, id: string): Promise<{ produkGroup: string } | undefined> {
	if (!/^\d+$/.test(id)) return undefined;
	const rows = await queryWith<{ ProdukGroup: string | null }>(
		`SELECT ProdukGroup FROM dbo.mProduk WHERE MemberID = @memberId AND IDProduk = @id AND TipeBarang = 'BJ'`,
		{ memberId, id: Number(id) }
	);
	return rows[0] ? { produkGroup: s(rows[0].ProdukGroup) } : undefined;
}

export async function produkIdTaken(memberId: number, produkId: string, exceptId?: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(
		`SELECT COUNT(*) AS n FROM dbo.mProduk WHERE MemberID = @memberId AND ProdukID = @produkId
		 ${exceptId ? 'AND IDProduk <> @exceptId' : ''}`,
		{ memberId, produkId, exceptId: exceptId ? Number(exceptId) : null }
	);
	return Number(rows[0]?.n ?? 0) > 0;
}

/** Every column the forms can write, by mProduk column name. */
export type BarangColumns = Partial<Record<
	| 'ProdukID' | 'NamaProduk' | 'ProdukGroup' | 'ProdukSubGroup' | 'KenaPPN' | 'StatusAktif'
	| 'DivisiID' | 'PrinsipalID' | 'SupplierID' | 'PrincipalBarcode' | 'keterangan' | 'SatKecil'
	| 'CurrID' | 'HargaBeli' | 'ListPrice' | 'HargaJualPPN'
	| 'tinggi' | 'lebar' | 'panjang' | 'berat' | 'MinStok' | 'MaxStok' | 'UmurStok',
	string | number | boolean | null
>>;

/** Defaults of the old `New` rule for the columns the form never shows. */
const INSERT_DEFAULTS: Record<string, string | number> = {
	TipeBarang: 'BJ',
	SatSedang: 'PCS',
	SatBesar: 'PCS',
	IsiSedang: 1,
	IsiBesar: 1,
	HargaJual: 0,
	HargaJualSedang: 0,
	HargaJualBesar: 0,
	HargaBeliPPN: 0
};

export async function insertBarang(memberId: number, values: BarangColumns, actor: string): Promise<string> {
	const all: Record<string, unknown> = { ...INSERT_DEFAULTS, HargaBeli: 0, ...values, MemberID: memberId, UserCreate: actor };
	const cols = Object.keys(all);
	const bound: Record<string, unknown> = {};
	cols.forEach((c, i) => (bound[`p${i}`] = all[c]));
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.mProduk (${cols.map((c) => `[${c}]`).join(', ')}, DateCreate)
		 OUTPUT INSERTED.IDProduk INTO @out
		 VALUES (${cols.map((_, i) => `@p${i}`).join(', ')}, GETDATE());
		 SELECT id FROM @out;`,
		bound
	);
	return String(rows[0].id);
}

export async function updateBarang(memberId: number, id: string, values: BarangColumns, actor: string): Promise<boolean> {
	if (!/^\d+$/.test(id)) return false;
	const cols = Object.keys(values);
	const bound: Record<string, unknown> = { memberId, id: Number(id), actor };
	cols.forEach((c, i) => (bound[`p${i}`] = values[c as keyof BarangColumns]));
	const sets = [...cols.map((c, i) => `[${c}] = @p${i}`), 'UserEdit = @actor', 'DateEdit = GETDATE()'];
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.mProduk SET ${sets.join(', ')}
		 WHERE MemberID = @memberId AND IDProduk = @id AND TipeBarang = 'BJ';
		 SELECT @@ROWCOUNT AS affected;`,
		bound
	);
	return (rows[0]?.affected ?? 0) > 0;
}

export async function deactivateBarang(memberId: number, id: string, actor: string): Promise<boolean> {
	if (!/^\d+$/.test(id)) return false;
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.mProduk SET StatusAktif = 0, UserDelete = @actor, DateDelete = GETDATE()
		 WHERE MemberID = @memberId AND IDProduk = @id AND TipeBarang = 'BJ';
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, id: Number(id), actor }
	);
	return (rows[0]?.affected ?? 0) > 0;
}
