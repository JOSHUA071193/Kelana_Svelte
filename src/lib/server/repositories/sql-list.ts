import { queryWith } from '$lib/server/db';
import {
	buildDistinctQuery,
	buildFilterSql,
	buildOrderBy,
	toDistinctResult,
	type SqlColumnMap
} from '$lib/server/services/sql-filter';
import { withoutFilter, type DistinctResult } from '$lib/table-filter';

/**
 * Lists paged in SQL: one spec (FROM, column map, search columns, tie-breakers) drives the page
 * query, its total and each column's filter checklist, so they always agree on which rows the
 * list holds. Column names only ever come from the spec; values are always parameters.
 */

export interface ListParams {
	page: number;
	pageSize: number;
	search?: string;
	sortBy?: string;
	sortDir?: 'asc' | 'desc';
	filters?: Record<string, string>;
}

export interface ListSpec {
	from: string;
	map: SqlColumnMap;
	/** Expressions the toolbar search looks in. */
	search: string[];
	tieBreakers: string[];
	/** Order when nothing is sorted; defaults to `tieBreakers`. */
	unsorted?: string[];
}

/** Conditions every query of the list carries regardless of the grid — e.g. a date range picked outside it. */
export interface BaseScope {
	where: string[];
	bound: Record<string, unknown>;
}

const NO_BASE: BaseScope = { where: [], bound: {} };

function escapeLike(value: string): string {
	return value.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
}

/** The WHERE conditions (and their parameters) of the list under the search and the given filters. */
export function listScope(
	spec: ListSpec,
	params: ListParams,
	filters: Record<string, string> | undefined,
	base: BaseScope = NO_BASE
) {
	const { clauses, params: filterParams } = buildFilterSql(filters, spec.map);
	const where = [...base.where, ...clauses];
	const bound: Record<string, unknown> = { ...base.bound, ...filterParams };
	const term = params.search?.trim();
	if (term) {
		bound.search = `%${escapeLike(term)}%`;
		where.push(
			`(${spec.search.map((col) => `ISNULL(CONVERT(nvarchar(4000), ${col}), '') LIKE @search ESCAPE '\\'`).join(' OR ')})`
		);
	}
	return { where, bound };
}

/** One page under the search, filters and sort, with the total from `COUNT(*) OVER()`. */
export async function listPage<R extends { TotalRows?: number }>(
	spec: ListSpec,
	select: string,
	params: ListParams,
	base: BaseScope = NO_BASE
): Promise<{ rows: R[]; total: number }> {
	const { where, bound } = listScope(spec, params, params.filters, base);
	const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
	const page = Math.max(1, params.page || 1);
	const pageSize = Math.max(1, params.pageSize || 20);
	const orderBy = buildOrderBy({
		map: spec.map,
		sortBy: params.sortBy,
		sortDir: params.sortDir,
		tieBreakers: spec.tieBreakers,
		unsorted: spec.unsorted
	});
	const rows = await queryWith<R>(
		`SELECT ${select}, COUNT(*) OVER() AS TotalRows
		 ${spec.from}
		 ${whereSql}
		 ORDER BY ${orderBy}
		 OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	if (rows.length > 0) return { rows, total: Number(rows[0].TotalRows ?? rows.length) };
	// Nothing on this page: either nothing matched or the page is past the end.
	const counted = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${spec.from} ${whereSql}`, bound);
	return { rows: [], total: Number(counted[0]?.n ?? 0) };
}

/** Checklist values for one column, under the search and every *other* column's filter. */
export async function listDistinct(
	spec: ListSpec,
	params: ListParams,
	column: string,
	q: string,
	base: BaseScope = NO_BASE
): Promise<DistinctResult> {
	const expr = spec.map[column];
	if (!expr) return { options: [], total: 0, truncated: false };
	const { where, bound } = listScope(spec, params, withoutFilter(params.filters, column), base);
	const query = buildDistinctQuery({ expr, from: spec.from, where, bound, q });
	return toDistinctResult(await queryWith<{ value: string; total: number }>(query.sql, query.bound));
}
