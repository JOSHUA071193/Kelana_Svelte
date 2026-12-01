import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { Perkiraan, PerkiraanLookups } from '$lib/types/perkiraan';
import type { PaginatedResult, PaginationParams } from '$lib/types';

/**
 * Daftar Perkiraan — `dbo.mAccount` (AccountTipe 'GL'), the old mPerkiraan1 controller.
 * Accounts are referenced by GL journals, AR/AP transactions and the GL reports (by AccountID or
 * AccountNo, without foreign keys), so "Hapus" switches an account off instead of deleting it.
 */

const BASE = `FROM dbo.mAccount a WHERE a.MemberID = @memberId AND a.AccountTipe = 'GL'`;

const COLUMN_MAP: SqlColumnMap = {
	accountNo: 'a.AccountNo',
	accountName: 'a.AccountName',
	tipePosted: "CASE WHEN ISNULL(a.TipePosted, 0) = 1 THEN 'yes' ELSE 'no' END",
	tipeAccount: 'LTRIM(a.TipeAccount)',
	noSeri: 'a.City',
	aktif: "CASE WHEN ISNULL(a.StatusAktif, 0) = 1 THEN 'yes' ELSE 'no' END",
	currId: 'a.CurrID'
};
const SEARCH = ['a.AccountNo', 'a.AccountName', 'a.TipeAccount', 'a.City'];

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? '' : String(v).trim());
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);

function mapRow(r: Row): Perkiraan {
	return {
		id: String(r.AccountID),
		accountNo: s(r.AccountNo),
		accountName: s(r.AccountName),
		tipePosted: r.TipePosted === true,
		tipeAccount: r.TipeAccount == null ? '' : String(r.TipeAccount).trimEnd(),
		noSeri: s(r.City),
		aktif: r.StatusAktif === true,
		currId: s(r.CurrID)
	};
}

function buildWhere(memberId: number, params: PaginationParams) {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	return { where: BASE + clauses.map((c) => ` AND ${c}`).join(''), bound };
}

/** Old grid: sortExpression="AccountNo asc". */
const orderBy = (params: PaginationParams) =>
	buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.AccountNo', 'a.AccountID'] });

const SELECT = 'a.AccountID, a.AccountNo, a.AccountName, a.TipePosted, a.TipeAccount, a.City, a.StatusAktif, a.CurrID';

async function listPage(memberId: number, params: PaginationParams, page: number, pageSize: number) {
	const { where, bound } = buildWhere(memberId, params);
	const rows = await queryWith<Row>(
		`SELECT ${SELECT}, COUNT(*) OVER() AS TotalRows ${where}
		 ORDER BY ${orderBy(params)} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	if (rows.length > 0) return { rows: rows.map(mapRow), total: Number(rows[0].TotalRows) };
	const c = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${where}`, bound);
	return { rows: [], total: Number(c[0]?.n ?? 0) };
}

async function findPage(memberId: number, params: PaginationParams, focusId: string, pageSize: number) {
	if (!/^\d+$/.test(focusId)) return null;
	const { where, bound } = buildWhere(memberId, params);
	const rows = await queryWith<{ rn: number }>(
		`SELECT rn FROM (SELECT a.AccountID, ROW_NUMBER() OVER (ORDER BY ${orderBy(params)}) AS rn ${where}) z WHERE z.AccountID = @focusId`,
		{ ...bound, focusId: Number(focusId) }
	);
	const rn = Number(rows[0]?.rn ?? 0);
	return rn > 0 ? Math.floor((rn - 1) / pageSize) + 1 : null;
}

export async function listPerkiraan(memberId: number, params: PaginationParams): Promise<PaginatedResult<Perkiraan>> {
	const pageSize = Math.min(500, Math.max(1, params.pageSize || 20));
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
 * dropdown_GL_TipeAccount (view_GL_TipeAccount = mPendukung where AccountTipe 'GL') and
 * ddw_mCurrency. Tipe Account values are kept untrimmed — the master stores some with a leading
 * space and the accounts carry them that way.
 */
export async function getPerkiraanLookups(): Promise<PerkiraanLookups> {
	const [tipe, currency] = await Promise.all([
		queryWith<{ v: string }>(`SELECT DISTINCT TipeAccount AS v FROM dbo.view_GL_TipeAccount WHERE TipeAccount IS NOT NULL`, {}),
		queryWith<{ v: string }>(`SELECT CurrID AS v FROM dbo.mCurrency ORDER BY DefaultCurrency DESC, CurrID`, {})
	]);
	const tipeAccount = tipe
		.map((r) => String(r.v).trimEnd())
		.filter((v) => v.trim())
		.sort((a, b) => a.trim().localeCompare(b.trim()))
		.map((v) => ({ value: v, label: v.trim() }));
	return { tipeAccount, currency: currency.map((r) => ({ value: s(r.v), label: s(r.v) })) };
}

export async function getPerkiraanCurrent(memberId: number, id: string): Promise<Perkiraan | undefined> {
	if (!/^\d+$/.test(id)) return undefined;
	const rows = await queryWith<Row>(`SELECT ${SELECT} ${BASE} AND a.AccountID = @id`, { memberId, id: Number(id) });
	return rows[0] ? mapRow(rows[0]) : undefined;
}

export async function accountNoTaken(memberId: number, accountNo: string, exceptId?: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(
		`SELECT COUNT(*) AS n ${BASE} AND a.AccountNo = @accountNo ${exceptId ? 'AND a.AccountID <> @exceptId' : ''}`,
		{ memberId, accountNo, exceptId: exceptId ? Number(exceptId) : null }
	);
	return Number(rows[0]?.n ?? 0) > 0;
}

export interface PerkiraanValues {
	AccountNo: string;
	AccountName: string;
	TipeAccount: string;
	City: string | null;
	CurrID: string;
	/** Set on create only — the old edit form shows it read-only. */
	TipePosted?: boolean;
	/** Set on edit only — a new account is always active. */
	StatusAktif?: boolean;
}

export async function insertPerkiraan(memberId: number, v: PerkiraanValues, actor: string): Promise<string> {
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.mAccount (AccountTipe, AccountNo, AccountName, TipePosted, TipeAccount, City, CurrID, StatusAktif, MemberID, CreatedUser, CreatedDate)
		 OUTPUT INSERTED.AccountID INTO @out
		 VALUES ('GL', @accountNo, @accountName, @tipePosted, @tipeAccount, @city, @currId, 1, @memberId, @actor, GETDATE());
		 SELECT id FROM @out;`,
		{
			memberId,
			actor,
			accountNo: v.AccountNo,
			accountName: v.AccountName,
			tipePosted: v.TipePosted ?? true,
			tipeAccount: v.TipeAccount,
			city: v.City,
			currId: v.CurrID
		}
	);
	return String(rows[0].id);
}

export async function updatePerkiraan(memberId: number, id: string, v: PerkiraanValues, actor: string): Promise<boolean> {
	if (!/^\d+$/.test(id)) return false;
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.mAccount SET AccountNo = @accountNo, AccountName = @accountName, TipeAccount = @tipeAccount, City = @city,
		        CurrID = @currId, StatusAktif = @aktif, UpdatedUser = @actor, UpdatedDate = GETDATE()
		 WHERE MemberID = @memberId AND AccountTipe = 'GL' AND AccountID = @id;
		 SELECT @@ROWCOUNT AS affected;`,
		{
			memberId,
			id: Number(id),
			actor,
			accountNo: v.AccountNo,
			accountName: v.AccountName,
			tipeAccount: v.TipeAccount,
			city: v.City,
			currId: v.CurrID,
			aktif: v.StatusAktif ?? true
		}
	);
	return (rows[0]?.affected ?? 0) > 0;
}

export async function deactivatePerkiraan(memberId: number, id: string, actor: string): Promise<boolean> {
	if (!/^\d+$/.test(id)) return false;
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.mAccount SET StatusAktif = 0, UpdatedUser = @actor, UpdatedDate = GETDATE()
		 WHERE MemberID = @memberId AND AccountTipe = 'GL' AND AccountID = @id;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, id: Number(id), actor }
	);
	return (rows[0]?.affected ?? 0) > 0;
}
