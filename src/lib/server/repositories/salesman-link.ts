import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';

/**
 * Link Salesman dari User (COT Sales120, mSalesman_Link1): the member's logins in the Sales role
 * and the salesman each one is (aspnet_Users.SalesmanID). The old app — and this one's
 * "Pindah Salesman" list — read the link from there, so it stays the place it is written.
 */

export interface SalesmanLinkRow {
	/** UserName — the row key. */
	id: string;
	userName: string;
	salesmanId: string;
	namaSalesman: string;
}

const FROM = `FROM dbo.aspnet_Users a
	LEFT JOIN dbo.mSalesman b ON a.MemberID = b.MemberID AND a.SalesmanID = b.SalesmanID
	WHERE a.MemberID = @memberId AND EXISTS (
	  SELECT 1 FROM dbo.aspnet_UsersInRoles c JOIN dbo.aspnet_Roles d ON d.RoleId = c.RoleId
	  WHERE c.UserId = a.UserId AND d.RoleName = 'Sales')`;

const COLUMN_MAP: SqlColumnMap = { userName: 'a.UserName', salesmanId: 'a.SalesmanID', namaSalesman: 'b.NamaSalesman' };

const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const s = (v: unknown) => (v == null ? '' : String(v).trim());

export async function listSalesmanLinks(memberId: number, params: PaginationParams): Promise<PaginatedResult<SalesmanLinkRow>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${Object.values(COLUMN_MAP).map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	// Old grid: sortExpression="UserName asc".
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.UserName'] });

	const pageSize = Math.min(500, Math.max(1, params.pageSize || 20));
	const total = Number((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n ?? 0);
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	let page = Math.min(Math.max(1, params.page || 1), totalPages);
	if (params.focusId) {
		const r = await queryWith<{ rn: number }>(
			`SELECT rn FROM (SELECT a.UserName, ROW_NUMBER() OVER (ORDER BY ${order}) AS rn ${FROM}${where}) z WHERE z.UserName = @focusId`,
			{ ...bound, focusId: params.focusId }
		);
		if (r[0]) page = Math.floor((Number(r[0].rn) - 1) / pageSize) + 1;
	}
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.UserName, a.SalesmanID, b.NamaSalesman ${FROM}${where}
		 ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map((r) => ({ id: s(r.UserName), userName: s(r.UserName), salesmanId: s(r.SalesmanID), namaSalesman: s(r.NamaSalesman) })),
		total,
		page,
		pageSize,
		totalPages
	};
}

/** A login of this member in the Sales role (the only ones the page lists). */
export async function isSalesLogin(memberId: number, userName: string): Promise<boolean> {
	const r = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM} AND a.UserName = @userName`, { memberId, userName });
	return Number(r[0]?.n ?? 0) > 0;
}

/** The old "Link Salesman" action (scoped to the member here). */
export async function linkSalesman(memberId: number, userName: string, salesmanId: string): Promise<void> {
	await queryWith(`UPDATE dbo.aspnet_Users SET SalesmanID = @salesmanId WHERE MemberID = @memberId AND UserName = @userName`, {
		memberId,
		userName,
		salesmanId
	});
}
