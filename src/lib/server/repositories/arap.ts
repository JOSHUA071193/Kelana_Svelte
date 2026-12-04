import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { ARAP_KIND, computeArap, type Arap, type ArapAccount, type ArapKind, type ArapTab, type ArapTotals } from '$lib/types/arap';

/** AR Penjualan / Retur and AP Pembelian / Retur — see $lib/types/arap. Every statement is scoped to the member. */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');

/** The old grids join the account and show only documents of active accounts. */
const FROM = `FROM dbo.ARAP a
	INNER JOIN dbo.mAccount b ON b.MemberID = a.MemberID AND b.AccountTipe = a.AccountTipe AND b.AccountNo = a.AccountNo AND b.StatusAktif = 1
	WHERE a.MemberID = @memberId AND a.AccountTipe = @accountTipe AND a.TipeDokumen = @tipeDokumen`;
const STATUS: Record<ArapTab, string> = { draft: 'a.StatusApproved = 0', history: 'a.StatusApproved = 1' };

const scope = (kind: ArapKind, memberId: number) => ({ memberId, accountTipe: ARAP_KIND[kind].accountTipe, tipeDokumen: ARAP_KIND[kind].tipeDokumen });

const COLUMN_MAP: SqlColumnMap = {
	tanggal: 'a.Tanggal',
	noBukti: 'a.NoBukti',
	accountNo: 'a.AccountNo',
	accountName: 'b.AccountName',
	dpp: 'a.DPP',
	ppn: 'a.PPN',
	tagihan: 'a.Tagihan',
	noPajak: 'a.NoPajak',
	keterangan: 'a.Keterangan'
};
const SEARCH = ['a.NoBukti', 'a.AccountNo', 'b.AccountName', 'a.NoPajak', 'a.Keterangan'];
const SELECT = `a.ARAP, a.Tanggal, a.NoBukti, a.AccountNo, b.AccountName, a.DPP, a.PPN, a.Tagihan, a.NoPajak, a.Keterangan`;

const mapArap = (r: Record<string, unknown>): Arap => ({
	id: String(r.ARAP),
	tanggal: isoDate(r.Tanggal),
	noBukti: s(r.NoBukti),
	accountNo: s(r.AccountNo),
	accountName: s(r.AccountName),
	dpp: n(r.DPP),
	ppn: n(r.PPN),
	tagihan: n(r.Tagihan),
	noPajak: s(r.NoPajak),
	keterangan: s(r.Keterangan)
});

/** grid1 of the draft / History controller (old order ARAP desc). */
export async function listArap(
	memberId: number,
	kind: ArapKind,
	tab: ArapTab,
	params: PaginationParams
): Promise<PaginatedResult<Arap> & { totals: ArapTotals }> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [STATUS[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { ...scope(kind, memberId), ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.ARAP DESC'] });
	const head = (
		await queryWith<Record<string, unknown>>(
			`SELECT COUNT(*) AS n, SUM(ISNULL(a.DPP, 0)) AS d, SUM(ISNULL(a.PPN, 0)) AS p, SUM(ISNULL(a.Tagihan, 0)) AS t ${FROM}${where}`,
			bound
		)
	)[0];
	const total = n(head?.n);
	const totals = { dpp: n(head?.d), ppn: n(head?.p), tagihan: n(head?.t) };
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapArap), total, page, pageSize, totalPages, totals };
}

export async function getArap(memberId: number, kind: ArapKind, tab: ArapTab, id: number): Promise<Arap | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND ${STATUS[tab]} AND a.ARAP = @id`, { ...scope(kind, memberId), id });
	return rows[0] ? mapArap(rows[0]) : undefined;
}

const ACCOUNT_QUERY = `SELECT AccountNo, AccountName, Address, City FROM dbo.mAccount
	WHERE MemberID = @memberId AND AccountTipe = @accountTipe AND StatusAktif = 1`;
const mapAccount = (r: Record<string, unknown>): ArapAccount => ({
	accountNo: s(r.AccountNo),
	accountName: s(r.AccountName),
	address: s(r.Address),
	city: s(r.City)
});

/** sp_retrieve_daftar_customer / sp_retrieve_daftar_supplier. */
export async function listArapAccounts(memberId: number, kind: ArapKind): Promise<ArapAccount[]> {
	const rows = await queryWith<Record<string, unknown>>(`${ACCOUNT_QUERY} ORDER BY AccountNo`, { memberId, accountTipe: ARAP_KIND[kind].accountTipe });
	return rows.map(mapAccount);
}

export async function getArapAccount(memberId: number, kind: ArapKind, accountNo: string): Promise<ArapAccount | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`${ACCOUNT_QUERY} AND AccountNo = @accountNo`, {
		memberId,
		accountTipe: ARAP_KIND[kind].accountTipe,
		accountNo
	});
	return rows[0] ? mapAccount(rows[0]) : undefined;
}

export interface ArapValues {
	tanggal: string;
	noBukti: string;
	keterangan: string;
	dpp: number;
	ppn: number;
	noPajak: string;
}

const amounts = (kind: ArapKind, v: ArapValues) => computeArap(v.dpp, v.ppn, ARAP_KIND[kind].negative);

/** New / Insert: Pembayaran 0, StatusApproved 0. */
export async function insertArap(memberId: number, kind: ArapKind, accountNo: string, v: ArapValues, actor: string): Promise<string> {
	const t = amounts(kind, v);
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.ARAP (AccountTipe, MemberID, Tanggal, NoBukti, TipeDokumen, AccountNo, Keterangan, DPP, PPN, Tagihan, Pembayaran, NoPajak,
		                       StatusApproved, CreatedUser, CreatedDate)
		 OUTPUT INSERTED.ARAP INTO @out
		 VALUES (@accountTipe, @memberId, @tanggal, @noBukti, @tipeDokumen, @accountNo, @keterangan, @dpp, @ppn, @tagihan, 0, @noPajak, 0, @actor, GETDATE());
		 SELECT id FROM @out;`,
		{ ...scope(kind, memberId), accountNo, ...v, ...t, actor }
	);
	return String(rows[0].id);
}

/** Edit / Update: the account stays (static on the old edit form). */
export async function updateArap(memberId: number, kind: ArapKind, id: number, v: ArapValues, actor: string): Promise<boolean> {
	const t = amounts(kind, v);
	const rows = await queryWith<{ affected: number }>(
		`UPDATE a SET Tanggal = @tanggal, NoBukti = @noBukti, Keterangan = @keterangan, DPP = @dpp, PPN = @ppn, Tagihan = @tagihan, NoPajak = @noPajak,
		        StatusApproved = 0, UpdatedUser = @actor, UpdatedDate = GETDATE()
		 ${FROM} AND ${STATUS.draft} AND a.ARAP = @id;
		 SELECT @@ROWCOUNT AS affected;`,
		{ ...scope(kind, memberId), id, ...v, ...t, actor }
	);
	return n(rows[0]?.affected) > 0;
}

export async function deleteArap(memberId: number, kind: ArapKind, id: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(`DELETE a ${FROM} AND ${STATUS.draft} AND a.ARAP = @id; SELECT @@ROWCOUNT AS affected;`, {
		...scope(kind, memberId),
		id
	});
	return n(rows[0]?.affected) > 0;
}

/** "Approved": update ARAP set StatusApproved = 1. */
export async function approveArap(memberId: number, kind: ArapKind, id: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE a SET StatusApproved = 1 ${FROM} AND ${STATUS.draft} AND a.ARAP = @id;
		 SELECT @@ROWCOUNT AS affected;`,
		{ ...scope(kind, memberId), id }
	);
	return n(rows[0]?.affected) > 0;
}
