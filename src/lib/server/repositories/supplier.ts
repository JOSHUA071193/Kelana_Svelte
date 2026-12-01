import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { Supplier, SupplierLookups } from '$lib/types/supplier';
import type { PaginatedResult, PaginationParams } from '$lib/types';

/**
 * Master Supplier — `dbo.mSupplier`, the old mSupplierPurchase1 controller (Purchase › Master ›
 * Supplier). The old command LEFT JOINs mPrinsipal for "Untuk Prinsipal"; here the join also
 * matches the member. mSupplier is used by mProduk, tPurchaseOrder1, tStok1, tAP_TRANS and
 * tAPBayar1 (a foreign key), so "Hapus" switches a supplier off instead of deleting it.
 */

const FROM = `FROM dbo.mSupplier a
	LEFT JOIN dbo.mPrinsipal b ON b.MemberID = a.MemberID AND b.PrinsipalID = a.PrinsipalID`;

const COLUMN_MAP: SqlColumnMap = {
	id: 'a.SupplierID',
	namaSupplier: 'a.NamaSupplier',
	telpon: 'a.Telpon',
	namaPimpinan: 'a.NamaPimpinan',
	namaPrinsipal: 'b.NamaPrinsipal',
	paymentTipe: "CASE a.PaymentTipe WHEN 'B' THEN 'BANK' WHEN 'T' THEN 'TUNAI' ELSE a.PaymentTipe END",
	currId: 'a.CurrID',
	topHari: 'a.TopHari',
	aktif: "CASE WHEN ISNULL(a.StatusAktif, 0) = 1 THEN 'yes' ELSE 'no' END"
};

const SEARCH = ['a.SupplierID', 'a.NamaSupplier', 'a.Telpon', 'a.NamaPimpinan', 'b.NamaPrinsipal', 'a.Alamat1', 'a.Alamat2'];

type Row = Record<string, unknown>;

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);

function mapRow(r: Row): Supplier {
	return {
		id: s(r.SupplierID),
		namaSupplier: s(r.NamaSupplier),
		alamat: s(r.Alamat1),
		kota: s(r.Alamat2),
		telpon: s(r.Telpon),
		fax: s(r.Fax),
		email: s(r.Email),
		flagNpwp: r.FlagNPWP == null ? '' : String(r.FlagNPWP),
		npwp: s(r.NPWP),
		namaPimpinan: s(r.NamaPimpinan),
		kreditLimit: n(r.KreditLimit),
		pctPot: n(r.PctPot),
		paymentTipe: s(r.PaymentTipe),
		bank1: s(r.Bank1),
		ac1: s(r.Ac1),
		an1: s(r.An1),
		bank2: s(r.Bank2),
		ac2: s(r.Ac2),
		an2: s(r.An2),
		bank3: s(r.Bank3),
		ac3: s(r.Ac3),
		an3: s(r.An3),
		topHari: n(r.TopHari),
		statusEkspedisi: s(r.StatusEkspedisi),
		hargaEkspedisiM3: n(r.harga_ekspedisi_m3),
		hargaEkspedisiKg: n(r.harga_ekspedisi_kg),
		hargaEkspedisiKoli: n(r.harga_ekspedisi_koli),
		tanggunganEkspedisi: s(r.tanggungan_ekspedisi),
		hargaVolume1: n(r.harga_volume1),
		hargaVolume2: n(r.harga_volume2),
		hargaCountainer1: n(r.harga_countainer1),
		hargaCountainer2: n(r.harga_countainer2),
		currId: s(r.CurrID),
		prinsipalId: s(r.PrinsipalID),
		namaPrinsipal: s(r.NamaPrinsipal),
		aktif: r.StatusAktif === true
	};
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

/** Old grid: sortExpression="SupplierID asc". */
const orderBy = (params: PaginationParams) =>
	buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.SupplierID'] });

async function listPage(memberId: number, params: PaginationParams, page: number, pageSize: number) {
	const { where, bound } = buildWhere(memberId, params);
	const rows = await queryWith<Row>(
		`SELECT a.*, b.NamaPrinsipal, COUNT(*) OVER() AS TotalRows ${FROM} ${where}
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
		`SELECT rn FROM (SELECT a.SupplierID, ROW_NUMBER() OVER (ORDER BY ${orderBy(params)}) AS rn ${FROM} ${where}) z
		 WHERE z.SupplierID = @focusId`,
		{ ...bound, focusId }
	);
	const rn = Number(rows[0]?.rn ?? 0);
	return rn > 0 ? Math.floor((rn - 1) / pageSize) + 1 : null;
}

export async function listSuppliers(memberId: number, params: PaginationParams): Promise<PaginatedResult<Supplier>> {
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

/**
 * ddw_mPrinsipal (the member's active principals) and ddw_mCurrency (global, the default
 * currency first — the old `New` rule picks `DefaultCurrency = 1`).
 */
export async function getSupplierLookups(memberId: number): Promise<SupplierLookups> {
	const opt = async (sql: string, params: Record<string, unknown>) =>
		(await queryWith<{ v: string; l: string }>(sql, params)).map((r) => ({ value: s(r.v), label: s(r.l) }));
	const [prinsipal, currency] = await Promise.all([
		opt(
			`SELECT PrinsipalID AS v, NamaPrinsipal + ' (' + PrinsipalID + ')' AS l FROM dbo.mPrinsipal
			 WHERE MemberID = @memberId AND ISNULL(StatusAktif, 1) = 1 ORDER BY NamaPrinsipal`,
			{ memberId }
		),
		opt(`SELECT CurrID AS v, CurrID AS l FROM dbo.mCurrency ORDER BY DefaultCurrency DESC, CurrID`, {})
	]);
	return { prinsipal, currency };
}

/** The stored lookup codes an edit may keep even if the master no longer lists them. */
export async function getSupplierCurrent(memberId: number, id: string): Promise<{ prinsipalId: string; currId: string } | undefined> {
	const rows = await queryWith<Row>(`SELECT PrinsipalID, CurrID FROM dbo.mSupplier WHERE MemberID = @memberId AND SupplierID = @id`, {
		memberId,
		id
	});
	return rows[0] ? { prinsipalId: s(rows[0].PrinsipalID), currId: s(rows[0].CurrID) } : undefined;
}

/** Every column the form writes, by mSupplier column name. */
export type SupplierColumns = Partial<
	Record<
		| 'SupplierID' | 'NamaSupplier' | 'Alamat1' | 'Alamat2' | 'Telpon' | 'Fax' | 'Email'
		| 'FlagNPWP' | 'NPWP' | 'NamaPimpinan' | 'KreditLimit' | 'PctPot' | 'PaymentTipe'
		| 'Bank1' | 'Ac1' | 'An1' | 'Bank2' | 'Ac2' | 'An2' | 'Bank3' | 'Ac3' | 'An3'
		| 'TopHari' | 'StatusEkspedisi' | 'harga_ekspedisi_m3' | 'harga_ekspedisi_kg' | 'harga_ekspedisi_koli'
		| 'tanggungan_ekspedisi' | 'harga_volume1' | 'harga_volume2' | 'harga_countainer1' | 'harga_countainer2'
		| 'CurrID' | 'PrinsipalID' | 'StatusAktif',
		string | number | boolean | null
	>
>;

/** Defaults of the old `New` rule for the columns the form never shows. */
const INSERT_DEFAULTS: Record<string, number> = { pct_risk: 0, pct_dist: 0, supplier_disc2: 0 };

/** Inserts unless the SupplierID is taken; false means it already exists for the member. */
export async function insertSupplier(memberId: number, values: SupplierColumns, actor: string): Promise<boolean> {
	const all: Record<string, unknown> = { ...INSERT_DEFAULTS, ...values, MemberID: memberId, StatusAktif: true, UserCreate: actor };
	const cols = Object.keys(all);
	const bound: Record<string, unknown> = { memberId, supplierId: values.SupplierID };
	cols.forEach((c, i) => (bound[`p${i}`] = all[c]));
	const rows = await queryWith<{ affected: number }>(
		`IF NOT EXISTS (SELECT 1 FROM dbo.mSupplier WITH (UPDLOCK, HOLDLOCK) WHERE MemberID = @memberId AND SupplierID = @supplierId)
		   INSERT INTO dbo.mSupplier (${cols.map((c) => `[${c}]`).join(', ')}, DateCreate)
		   VALUES (${cols.map((_, i) => `@p${i}`).join(', ')}, GETDATE());
		 SELECT @@ROWCOUNT AS affected;`,
		bound
	);
	return (rows[0]?.affected ?? 0) > 0;
}

export async function updateSupplier(memberId: number, id: string, values: SupplierColumns, actor: string): Promise<boolean> {
	const cols = Object.keys(values).filter((c) => c !== 'SupplierID');
	const bound: Record<string, unknown> = { memberId, id, actor };
	cols.forEach((c, i) => (bound[`p${i}`] = values[c as keyof SupplierColumns]));
	const sets = [...cols.map((c, i) => `[${c}] = @p${i}`), 'UserEdit = @actor', 'DateEdit = GETDATE()'];
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.mSupplier SET ${sets.join(', ')} WHERE MemberID = @memberId AND SupplierID = @id;
		 SELECT @@ROWCOUNT AS affected;`,
		bound
	);
	return (rows[0]?.affected ?? 0) > 0;
}

export async function deactivateSupplier(memberId: number, id: string, actor: string): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.mSupplier SET StatusAktif = 0, UserDelete = @actor, DateDelete = GETDATE()
		 WHERE MemberID = @memberId AND SupplierID = @id;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, id, actor }
	);
	return (rows[0]?.affected ?? 0) > 0;
}
