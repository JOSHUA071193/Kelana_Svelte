import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { MobileLinkOption, MobileUser, MobileUserType } from '$lib/types/mobile-user';

/**
 * Setup User — see $lib/types/mobile-user. Salesman and teknisi names come from the user's
 * member (COT joined mSalesman / mTeknisi on the code alone). Passwords, hashes and tokens are
 * never read.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
/** Wall-clock 'yyyy-MM-dd HH:mm' (the driver reads datetime as UTC). */
const iso = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 16).replace('T', ' ') : '');

const FROM = `FROM dbo.tbset_user a
	LEFT JOIN dbo.mSalesman b ON b.MemberID = @memberId AND b.SalesmanID = a.SalesmanID
	LEFT JOIN dbo.mTeknisi c ON c.MemberID = @memberId AND c.TeknisiID = a.TeknisiID`;

const COLUMN_MAP: SqlColumnMap = {
	username: 'a.username',
	registered: 'ISNULL(a.registered, 0)',
	userType: 'a.user_type',
	namaSalesman: 'b.NamaSalesman',
	namaTeknisi: 'c.NamaTeknisi',
	userinput: 'a.userinput',
	dateinput: 'a.dateinput',
	useredit: 'a.useredit',
	dateedit: 'a.dateedit',
	deactivatedBy: 'a.deactivated_by',
	deactivatedAt: 'a.deactivated_at'
};
const SEARCH = ['a.username', 'a.user_type', 'a.SalesmanID', 'b.NamaSalesman', 'a.TeknisiID', 'c.NamaTeknisi'];

const SELECT = `a.id, a.username, a.registered, a.user_type, a.SalesmanID, b.NamaSalesman, a.TeknisiID, c.NamaTeknisi, a.userinput, a.dateinput,
	a.useredit, a.dateedit, a.deactivated_by, a.deactivated_at, a.pwd_update_at, a.pwd_update_by, a.last_login_at, a.last_login_device`;

function mapRow(r: Record<string, unknown>): MobileUser {
	return {
		id: String(r.id),
		username: s(r.username),
		registered: r.registered === true,
		userType: s(r.user_type),
		salesmanId: s(r.SalesmanID),
		namaSalesman: s(r.NamaSalesman),
		teknisiId: s(r.TeknisiID),
		namaTeknisi: s(r.NamaTeknisi),
		userinput: s(r.userinput),
		dateinput: iso(r.dateinput),
		useredit: s(r.useredit),
		dateedit: iso(r.dateedit),
		deactivatedBy: s(r.deactivated_by),
		deactivatedAt: iso(r.deactivated_at),
		pwdUpdateAt: iso(r.pwd_update_at),
		pwdUpdateBy: s(r.pwd_update_by),
		lastLoginAt: iso(r.last_login_at),
		lastLoginDevice: s(r.last_login_device)
	};
}

/** mMobile_UserSetup grid1. */
export async function listMobileUsers(memberId: number, params: PaginationParams): Promise<PaginatedResult<MobileUser>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.username', 'a.id'] });
	const total = Number((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n ?? 0);
	const pageSize = Math.min(50_000, Math.max(1, params.pageSize || 20));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`, {
		...bound,
		offset: (page - 1) * pageSize,
		limit: pageSize
	});
	return { rows: rows.map(mapRow), total, page, pageSize, totalPages };
}

export async function getMobileUser(memberId: number, id: number): Promise<MobileUser | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} WHERE a.id = @id`, { memberId, id });
	return rows[0] ? mapRow(rows[0]) : undefined;
}

/** ddw_mSalesman / ddw_mTeknisi: the member's active ones. */
export async function listMobileLinks(memberId: number): Promise<{ salesman: MobileLinkOption[]; teknisi: MobileLinkOption[] }> {
	const [sales, tek] = [
		await queryWith<Record<string, unknown>>(
			`SELECT SalesmanID, NamaSalesman FROM dbo.mSalesman WHERE MemberID = @memberId AND ISNULL(StatusAktif, 1) = 1 ORDER BY SalesmanID`,
			{ memberId }
		),
		await queryWith<Record<string, unknown>>(
			`SELECT TeknisiID, NamaTeknisi FROM dbo.mTeknisi WHERE MemberID = @memberId AND ISNULL(StatusAktif, 1) = 1 ORDER BY TeknisiID`,
			{ memberId }
		)
	];
	return {
		salesman: sales.map((r) => ({ id: s(r.SalesmanID), nama: s(r.NamaSalesman) })),
		teknisi: tek.map((r) => ({ id: s(r.TeknisiID), nama: s(r.NamaTeknisi) }))
	};
}

/** The user already linked to that salesman, other than `exceptId`. */
async function salesmanTakenBy(salesmanId: string, exceptId: number | null): Promise<string | null> {
	const rows = await queryWith<{ username: string }>(
		`SELECT TOP 1 username FROM dbo.tbset_user WHERE SalesmanID = @salesmanId AND (@exceptId IS NULL OR id <> @exceptId)`,
		{ salesmanId, exceptId }
	);
	return rows[0] ? s(rows[0].username) : null;
}

export type MobileUserResult = { ok: true } | { ok: false; error: string; field?: string };

/** "Buat Account" (dialog_UserMobile → SP_CreateUserMobile). */
export async function createMobileUser(username: string, userType: MobileUserType, salesmanId: string | null, actor: string): Promise<MobileUserResult> {
	const dup = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.tbset_user WHERE username = @username`, { username });
	if (Number(dup[0]?.n) > 0) return { ok: false, error: 'UserName telah ada. Harap gunakan UserName lain.', field: 'username' };
	if (salesmanId) {
		const by = await salesmanTakenBy(salesmanId, null);
		if (by) return { ok: false, error: `Salesman telah ada (user ${by}). Harap gunakan Salesman lain.`, field: 'salesmanId' };
	}
	await queryWith(`EXEC dbo.SP_CreateUserMobile @username, @usertype, @salesmanId, @actor`, { username, usertype: userType, salesmanId, actor });
	const made = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.tbset_user WHERE username = @username`, { username });
	return Number(made[0]?.n) > 0 ? { ok: true } : { ok: false, error: 'Gagal membuat user.' };
}

/** editForm1 Update (r101 / r102): the audit and the deactivation stamp follow Aktif. */
export async function updateMobileUser(
	id: number,
	v: { registered: boolean; userType: MobileUserType; salesmanId: string | null; teknisiId: string | null },
	actor: string
): Promise<MobileUserResult | 'gone'> {
	if (v.salesmanId) {
		const by = await salesmanTakenBy(v.salesmanId, id);
		if (by) return { ok: false, error: `Nama Salesman telah terdaftar (user ${by}), harap gunakan Salesman lain.`, field: 'salesmanId' };
	}
	const rows = await queryWith<{ id: number }>(
		`UPDATE dbo.tbset_user
		 SET registered = @registered, user_type = @userType, SalesmanID = @salesmanId, TeknisiID = @teknisiId,
		     useredit = @actor, dateedit = GETDATE(),
		     deactivated_by = CASE WHEN @registered = 1 THEN NULL WHEN ISNULL(registered, 0) = 0 THEN deactivated_by ELSE @actor END,
		     deactivated_at = CASE WHEN @registered = 1 THEN NULL WHEN ISNULL(registered, 0) = 0 THEN deactivated_at ELSE GETDATE() END
		 OUTPUT INSERTED.id
		 WHERE id = @id`,
		{ id, registered: v.registered, userType: v.userType, salesmanId: v.salesmanId, teknisiId: v.teknisiId, actor }
	);
	return rows.length ? { ok: true } : 'gone';
}
