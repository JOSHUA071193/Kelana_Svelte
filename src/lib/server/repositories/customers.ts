import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { Customer, CustomerDetail, CustomerLookups } from '$lib/types/customer';
import type { PaginatedResult, PaginationParams } from '$lib/types';

/**
 * Customer — dbo.mCustomer (COT mCustomerSales1). Lookup names come from the old command's left
 * joins, here also matched on MemberID. The salesman is the customer's row in
 * mCustomerBySalesman (MasterList Customer - Salesman; on DEMO_KELANA no customer has two, so
 * the join never duplicates a row).
 *
 * mCustomer is referenced by SO, SJ and AR, so a customer is never deleted — "Hapus" switches
 * it off (StatusAktif = 0), unlike the old page's plain Delete.
 */

const FROM = `FROM dbo.mCustomer a
	LEFT JOIN dbo.mCustGroup e  ON e.MemberID = a.MemberID AND e.CustGroup = a.CustGroup
	LEFT JOIN dbo.mTipeHarga g  ON g.MemberID = a.MemberID AND g.TipeHarga = a.TipeHarga
	LEFT JOIN dbo.mCustomerBySalesman h ON h.MemberID = a.MemberID AND h.CustomerID = a.CustomerID
	LEFT JOIN dbo.mSalesman i   ON i.MemberID = a.MemberID AND i.SalesmanID = h.SalesmanID`;

const yesNo = (col: string) => `CASE WHEN ISNULL(${col}, 0) = 1 THEN 'yes' ELSE 'no' END`;

const COLUMN_MAP: SqlColumnMap = {
	id: 'a.CustomerID',
	namaCustGroup: 'e.NamaCustGroup',
	customerName: 'a.CustomerName',
	namaSalesman: 'i.NamaSalesman',
	kota: 'a.Kota',
	namaTipeHarga: 'g.NamaTipeHarga',
	npwp: 'a.NPWP',
	statusBlok: yesNo('a.StatusBlok'),
	kontrolDueDate: yesNo('a.KontrolDueDate'),
	kontrolKreditLimit: yesNo('a.KontrolKreditLimit'),
	aktif: yesNo('a.StatusAktif')
};

const SEARCH = ['a.CustomerID', 'a.CustomerName', 'a.Kota', 'e.NamaCustGroup', 'i.NamaSalesman', 'a.NPWP', 'a.Phone'];

/** Form field → mCustomer column, for both reading and writing. */
export const CUSTOMER_COLUMNS = {
	prefixName: 'PrefixName',
	customerName: 'CustomerName',
	customerAddress: 'CustomerAddress',
	customerPostCode: 'CustomerPostCode',
	kota: 'Kota',
	phone: 'Phone',
	fax: 'Fax',
	latitude: 'latitude',
	longitude: 'longitude',
	aktif: 'StatusAktif',
	kodeFaktur: 'KodeFaktur',
	umurFaktur: 'UmurFaktur',
	toleransiUmurFaktur: 'ToleransiUmurFaktur',
	statusBlok: 'StatusBlok',
	kontrolDueDate: 'KontrolDueDate',
	kontrolKreditLimit: 'KontrolKreditLimit',
	totalKreditLimit: 'TotalKreditLimit',
	tipePembayaran: 'TipePembayaran',
	bankId1: 'BankID1',
	bankAc1: 'BankAC1',
	bankId2: 'BankID2',
	bankAc2: 'BankAC2',
	custGroup: 'CustGroup',
	custTipe: 'CustTipe',
	areaSales: 'AreaSales',
	areaKirim: 'AreaKirim',
	custSegment: 'CustSegment',
	customerTaxName: 'CustomerTaxName',
	customerTaxAddress: 'CustomerTaxAddress',
	customerTaxPostCode: 'CustomerTaxPostCode',
	npwp: 'NPWP',
	noKtp: 'NoKTP',
	tipeHarga: 'TipeHarga',
	customerGroup: 'CustomerGroup',
	customerEmail: 'CustomerEmail',
	kontakPerson1: 'KontakPerson1',
	kontakPerson2: 'KontakPerson2',
	keterangan1: 'Keterangan1',
	keterangan2: 'Keterangan2',
	keterangan3: 'Keterangan3'
} as const;

export type CustomerField = keyof typeof CUSTOMER_COLUMNS;
export type CustomerValues = Partial<Record<CustomerField, string | number | boolean>>;

const BOOLS: CustomerField[] = ['aktif', 'statusBlok', 'kontrolDueDate', 'kontrolKreditLimit'];
const NUMS: CustomerField[] = ['umurFaktur', 'toleransiUmurFaktur', 'totalKreditLimit'];

const SELECT = [
	'a.CustomerID',
	...Object.values(CUSTOMER_COLUMNS).map((c) => `a.[${c}]`),
	'e.NamaCustGroup',
	'g.NamaTipeHarga',
	'i.NamaSalesman'
].join(', ');

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? '' : String(v).trim());

function mapRow(r: Row): Customer {
	const out: Record<string, unknown> = {
		id: s(r.CustomerID),
		namaCustGroup: s(r.NamaCustGroup),
		namaTipeHarga: s(r.NamaTipeHarga),
		namaSalesman: s(r.NamaSalesman)
	};
	for (const [field, col] of Object.entries(CUSTOMER_COLUMNS) as [CustomerField, string][]) {
		const v = r[col];
		out[field] = BOOLS.includes(field) ? v === true : NUMS.includes(field) ? Number(v ?? 0) : s(v);
	}
	return out as unknown as Customer;
}

function escapeLike(value: string): string {
	return value.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
}

function buildWhere(memberId: number, params: PaginationParams) {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = ['a.MemberID = @memberId', ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	return { where: `WHERE ${clauses.join(' AND ')}`, bound };
}

/** Old grid: sortExpression="NamaCustGroup asc"; CustomerID keeps the order stable. */
const orderBy = (params: PaginationParams) =>
	buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['e.NamaCustGroup', 'a.CustomerID'] });

async function listPage(memberId: number, params: PaginationParams, page: number, pageSize: number) {
	const { where, bound } = buildWhere(memberId, params);
	const rows = await queryWith<Row>(
		`SELECT ${SELECT}, COUNT(*) OVER() AS TotalRows ${FROM} ${where}
		 ORDER BY ${orderBy(params)} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	if (rows.length > 0) return { rows: rows.map(mapRow), total: Number(rows[0].TotalRows) };
	const c = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM} ${where}`, bound);
	return { rows: [], total: Number(c[0]?.n ?? 0) };
}

async function findPage(memberId: number, params: PaginationParams, focusId: string, pageSize: number) {
	const { where, bound } = buildWhere(memberId, params);
	const rows = await queryWith<{ rn: number }>(
		`SELECT rn FROM (SELECT a.CustomerID, ROW_NUMBER() OVER (ORDER BY ${orderBy(params)}) AS rn ${FROM} ${where}) z
		 WHERE z.CustomerID = @focusId`,
		{ ...bound, focusId }
	);
	const rn = Number(rows[0]?.rn ?? 0);
	return rn > 0 ? Math.floor((rn - 1) / pageSize) + 1 : null;
}

export async function listCustomers(memberId: number, params: PaginationParams): Promise<PaginatedResult<Customer>> {
	const pageSize = Math.min(500, Math.max(1, params.pageSize || 15));
	let page = Math.max(1, params.page || 1);
	if (params.focusId) page = (await findPage(memberId, params, params.focusId, pageSize)) ?? page;
	let { rows, total } = await listPage(memberId, params, page, pageSize);
	let totalPages = Math.max(1, Math.ceil(total / pageSize));
	if (rows.length === 0 && total > 0 && page > totalPages) {
		page = totalPages;
		({ rows, total } = await listPage(memberId, params, page, pageSize));
		totalPages = Math.max(1, Math.ceil(total / pageSize));
	}
	return { rows, total, page, pageSize, totalPages };
}

export async function getCustomerLookups(memberId: number): Promise<CustomerLookups> {
	const opt = async (sql: string) =>
		(await queryWith<{ v: string; l: string }>(sql, { memberId })).map((r) => ({ value: s(r.v), label: s(r.l) }));
	const [areaSales, areaKirim, custSegment, custGroup, custTipe, tipeHarga] = await Promise.all([
		opt(`SELECT AreaSales v, AreaSales + ' — ' + ISNULL(NamaAreaSales, '') l FROM dbo.mAreaSales WHERE MemberID = @memberId ORDER BY AreaSales`),
		opt(`SELECT AreaKirim v, AreaKirim + ' — ' + ISNULL(NamaAreaKirim, '') l FROM dbo.mAreaKirim WHERE MemberID = @memberId ORDER BY AreaKirim`),
		opt(`SELECT CustSegment v, CustSegment + ' — ' + ISNULL(NamaCustSegment, '') l FROM dbo.mCustSegment WHERE MemberID = @memberId ORDER BY CustSegment`),
		opt(`SELECT CustGroup v, CustGroup + ' — ' + ISNULL(NamaCustGroup, '') l FROM dbo.mCustGroup WHERE MemberID = @memberId ORDER BY CustGroup`),
		opt(`SELECT CustTipe v, CustTipe + ' — ' + ISNULL(NamaCustTipe, '') l FROM dbo.mCustTipe WHERE MemberID = @memberId ORDER BY CustTipe`),
		opt(`SELECT TipeHarga v, ISNULL(NamaTipeHarga, TipeHarga) l FROM dbo.mTipeHarga WHERE MemberID = @memberId ORDER BY TipeHarga`)
	]);
	return { areaSales, areaKirim, custSegment, custGroup, custTipe, tipeHarga };
}

export async function customerExists(memberId: number, id: string): Promise<boolean> {
	const r = await queryWith<{ n: number }>(`SELECT COUNT(*) n FROM dbo.mCustomer WHERE MemberID = @memberId AND CustomerID = @id`, { memberId, id });
	return Number(r[0]?.n ?? 0) > 0;
}

/** Old `New` rule: 'CUST0' + (highest number after it + 1), over the whole table. */
export async function nextCustomerId(): Promise<string> {
	const r = await queryWith<{ n: number | null }>(
		`SELECT MAX(TRY_CAST(SUBSTRING(CustomerID, 6, 50) AS int)) AS n FROM dbo.mCustomer WHERE CustomerID LIKE 'CUST0%'`,
		{}
	);
	return r[0]?.n == null ? 'CUST01' : `CUST0${Number(r[0].n) + 1}`;
}

function columnsOf(values: CustomerValues) {
	return (Object.keys(values) as CustomerField[]).map((f) => ({ col: CUSTOMER_COLUMNS[f], value: values[f] }));
}

export async function insertCustomer(memberId: number, id: string, values: CustomerValues, actor: string, extra: Record<string, string>): Promise<void> {
	const cols = [...columnsOf(values), ...Object.entries(extra).map(([col, value]) => ({ col, value }))];
	const bound: Record<string, unknown> = { memberId, id, actor };
	cols.forEach((c, i) => (bound[`p${i}`] = c.value));
	await queryWith(
		`INSERT INTO dbo.mCustomer (MemberID, CustomerID, ${cols.map((c) => `[${c.col}]`).join(', ')}, UserCreate, DateCreate)
		 VALUES (@memberId, @id, ${cols.map((_, i) => `@p${i}`).join(', ')}, @actor, GETDATE())`,
		bound
	);
}

export async function updateCustomer(memberId: number, id: string, values: CustomerValues, actor: string): Promise<boolean> {
	const cols = columnsOf(values);
	const bound: Record<string, unknown> = { memberId, id, actor };
	cols.forEach((c, i) => (bound[`p${i}`] = c.value));
	const r = await queryWith<{ affected: number }>(
		`UPDATE dbo.mCustomer SET ${cols.map((c, i) => `[${c.col}] = @p${i}`).join(', ')}, UserEdit = @actor, DateEdit = GETDATE()
		 WHERE MemberID = @memberId AND CustomerID = @id; SELECT @@ROWCOUNT AS affected;`,
		bound
	);
	return (r[0]?.affected ?? 0) > 0;
}

export async function deactivateCustomer(memberId: number, id: string, actor: string): Promise<boolean> {
	const r = await queryWith<{ affected: number }>(
		`UPDATE dbo.mCustomer SET StatusAktif = 0, UserDelete = @actor, DateDelete = GETDATE()
		 WHERE MemberID = @memberId AND CustomerID = @id; SELECT @@ROWCOUNT AS affected;`,
		{ memberId, id, actor }
	);
	return (r[0]?.affected ?? 0) > 0;
}

const iso = (v: unknown) => (v ? new Date(v as Date).toISOString() : '');

/** Kontak Person (mCustomer_CP), Kredit Limit per Prinsipal and Log of one customer. */
export async function getCustomerDetail(memberId: number, id: string): Promise<CustomerDetail | null> {
	const p = { memberId, id };
	const [head, kontak, limit, log] = await Promise.all([
		queryWith<Row>(`SELECT CustomerID, CustomerName FROM dbo.mCustomer WHERE MemberID = @memberId AND CustomerID = @id`, p),
		queryWith<Row>(
			`SELECT LineID, KontakPerson, Phone, Jabatan, Email, StatusAktif FROM dbo.mCustomer_CP
			 WHERE MemberID = @memberId AND CustomerID = @id ORDER BY ISNULL(StatusAktif, 0) DESC, LineID`,
			p
		),
		queryWith<Row>(
			`SELECT a.KreditLimitID, a.PrinsipalID, b.NamaPrinsipal, a.KreditLimit FROM dbo.mCustomerKreditLimit a
			 INNER JOIN dbo.mPrinsipal b ON a.MemberID = b.MemberID AND a.PrinsipalID = b.PrinsipalID
			 WHERE a.MemberID = @memberId AND a.CustomerID = @id ORDER BY a.PrinsipalID`,
			p
		),
		queryWith<Row>(
			`SELECT LineID, Keterangan, UserCreate, DateCreate, UserEdit, DateEdit FROM dbo.mCustomer_Log
			 WHERE MemberID = @memberId AND CustomerID = @id ORDER BY DateCreate DESC, LineID DESC`,
			p
		)
	]);
	if (!head[0]) return null;
	return {
		customerId: s(head[0].CustomerID),
		customerName: s(head[0].CustomerName),
		kontak: kontak.map((r) => ({
			id: String(r.LineID),
			kontakPerson: s(r.KontakPerson),
			phone: s(r.Phone),
			jabatan: s(r.Jabatan),
			email: s(r.Email),
			aktif: r.StatusAktif === true
		})),
		kreditLimit: limit.map((r) => ({
			id: String(r.KreditLimitID),
			prinsipalId: s(r.PrinsipalID),
			namaPrinsipal: s(r.NamaPrinsipal),
			kreditLimit: Number(r.KreditLimit ?? 0)
		})),
		log: log.map((r) => ({
			id: String(r.LineID),
			keterangan: s(r.Keterangan),
			userCreate: s(r.UserCreate),
			dateCreate: iso(r.DateCreate),
			userEdit: s(r.UserEdit),
			dateEdit: iso(r.DateEdit)
		}))
	};
}
