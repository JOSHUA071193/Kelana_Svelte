import type { PaginatedResult, PaginationParams } from '$lib/types';
import { DISTINCT_LIMIT, decodeOneOfValues, withoutFilter, type DistinctResult } from '$lib/table-filter';

/**
 * In-memory stand-in for what will become a paged SQL Server query
 * (`OFFSET ... FETCH NEXT ...` + `WHERE` + `ORDER BY`). Keeping the same
 * {@link PaginationParams} -> {@link PaginatedResult} contract here means the
 * only thing that changes when we swap to a real DB is what's inside this file.
 */
export function paginate<T>(
	allRows: T[],
	params: PaginationParams,
	options: {
		searchFields?: (row: T) => string[];
		sort?: (rows: T[], sortBy: string, sortDir: 'asc' | 'desc') => T[];
	} = {}
): PaginatedResult<T> {
	const page = Math.max(1, params.page || 1);
	const pageSize = Math.max(1, params.pageSize || 20);

	let rows = filterRows(allRows, params, options.searchFields);

	if (params.sortBy && options.sort) {
		rows = options.sort(rows, params.sortBy, params.sortDir ?? 'asc');
	}

	const total = rows.length;
	const totalPages = Math.max(1, Math.ceil(total / pageSize));

	// After add/edit the list is opened with ?focus=<id> and no explicit page —
	// land on whichever page actually holds that row so the UI can flag it.
	let effectivePage = Math.min(page, totalPages);
	if (params.focusId) {
		const idx = rows.findIndex((r) => (r as { id?: unknown }).id === params.focusId);
		if (idx !== -1) effectivePage = Math.floor(idx / pageSize) + 1;
	}

	const start = (effectivePage - 1) * pageSize;
	const pageRows = rows.slice(start, start + pageSize);

	return { rows: pageRows, total, page: effectivePage, pageSize, totalPages };
}

/** Search plus every column filter — everything that decides which rows a list holds, before sorting and paging. */
function filterRows<T>(
	allRows: T[],
	params: Pick<PaginationParams, 'search' | 'filters'>,
	searchFields?: (row: T) => string[]
): T[] {
	let rows = allRows;

	const search = params.search?.trim().toLowerCase();
	if (search && searchFields) {
		rows = rows.filter((row) => searchFields(row).some((field) => field?.toLowerCase().includes(search)));
	}

	if (params.filters) {
		for (const [key, token] of Object.entries(params.filters)) {
			if (!token) continue;
			rows = rows.filter((row) => matchesFilterToken((row as Record<string, unknown>)[key], token));
		}
	}
	return rows;
}

/** What a cell reads as to the filters: null and undefined are the empty string. */
function cellText(raw: unknown): string {
	return raw === undefined || raw === null ? '' : String(raw);
}

/**
 * In-memory counterpart of `buildDistinctQuery` in ./sql-filter: the distinct values of one
 * column for its filter checklist, over every row the list would hold — not just the page the
 * browser has. Same scope (search and every *other* column's filter), same order (empty first,
 * numbers as numbers, then text) and same cap, so a grid behaves the same whichever side pages it.
 *
 * Values are deduplicated the way `oneof` matches them — trimmed and case-insensitive — so
 * "PT ABC" and "pt abc " show once rather than as two ticks that each select both.
 */
export function distinctValues<T>(
	allRows: T[],
	params: Pick<PaginationParams, 'search' | 'filters'>,
	column: string,
	q: string,
	searchFields?: (row: T) => string[]
): DistinctResult {
	const rows = filterRows(allRows, { ...params, filters: withoutFilter(params.filters, column) }, searchFields);
	const needle = q.trim().toLowerCase();

	const seen = new Map<string, string>();
	for (const row of rows) {
		const value = cellText((row as Record<string, unknown>)[column]).trim();
		const key = value.toLowerCase();
		if (seen.has(key) || (needle && !key.includes(needle))) continue;
		seen.set(key, value);
	}

	// Plain decimals only: `Number` also reads "1E5" and "0x1F", which are addresses and codes here.
	const rank = (v: string) => (v === '' ? 0 : /^-?\d+(\.\d+)?$/.test(v) ? 1 : 2);
	const values = [...seen.values()].sort((a, b) => {
		const ra = rank(a);
		const rb = rank(b);
		if (ra !== rb) return ra - rb;
		if (ra === 1) return Number(a) - Number(b);
		return a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' });
	});

	return {
		options: values.slice(0, DISTINCT_LIMIT).map((value) => ({ value })),
		total: values.length,
		truncated: values.length > DISTINCT_LIMIT
	};
}

/**
 * Matches a raw cell value against a column filter token. A token with no `op:` prefix is
 * the legacy format (comma-separated OR list, substring match) used by the Excel-style
 * checklist/text filters. An `op:value` token is an advanced, type-aware condition set from
 * the column header menu — see {@link parseTableParams}.
 */
export function matchesFilterToken(rawCell: unknown, token: string): boolean {
	const sep = token.indexOf(':');
	const op = sep === -1 ? 'in' : token.slice(0, sep);
	const value = sep === -1 ? token : token.slice(sep + 1);

	const strCell = cellText(rawCell);
	const lowerCell = strCell.toLowerCase();
	const lowerValue = value.toLowerCase();

	switch (op) {
		case 'in': {
			const options = value
				.split(',')
				.map((v) => v.trim().toLowerCase())
				.filter(Boolean);
			return options.length === 0 || options.some((v) => lowerCell.includes(v));
		}
		case 'oneof': {
			// Exact match against the ticked options, unlike `in` which is a substring test. Same
			// token format as the SQL side — URI-encoded values, empty allowed ($lib/table-filter).
			const options = decodeOneOfValues(value).map((v) => v.trim().toLowerCase());
			if (options.length === 0) return true;
			// A multi-valued cell (a user's modules) matches when any one of its values is ticked;
			// as a single string it would read "sales,inventory" and match nothing.
			const cells = Array.isArray(rawCell) ? rawCell.map((v) => cellText(v)) : [strCell];
			// Trimmed on both sides: the checklist offers trimmed values (see `distinctValues`).
			return cells.some((cell) => options.includes(cell.trim().toLowerCase()));
		}
		case 'contains':
			return lowerCell.includes(lowerValue);
		case 'notcontains':
			return !lowerCell.includes(lowerValue);
		case 'startswith':
			return lowerCell.startsWith(lowerValue);
		case 'endswith':
			return lowerCell.endsWith(lowerValue);
		case 'eq':
			return lowerCell === lowerValue;
		case 'neq':
			return lowerCell !== lowerValue;
		case 'empty':
			return strCell.trim() === '';
		case 'notempty':
			return strCell.trim() !== '';
		case 'gt':
			return Number(rawCell) > Number(value);
		case 'gte':
			return Number(rawCell) >= Number(value);
		case 'lt':
			return Number(rawCell) < Number(value);
		case 'lte':
			return Number(rawCell) <= Number(value);
		case 'nbetween': {
			// Same as the SQL side: either side may be empty, and both ends count.
			const [min = '', max = ''] = value.split(',');
			if (rawCell === null || rawCell === undefined || strCell.trim() === '') return false;
			const n = Number(rawCell);
			if (Number.isNaN(n)) return false;
			if (min !== '' && Number.isFinite(Number(min)) && n < Number(min)) return false;
			if (max !== '' && Number.isFinite(Number(max)) && n > Number(max)) return false;
			return true;
		}
		case 'before':
			return new Date(strCell).getTime() < new Date(value).getTime();
		case 'after':
			return new Date(strCell).getTime() > new Date(value).getTime();
		case 'dbetween': {
			// Same as the SQL side: the end day counts whole, and either side may be empty.
			const [start = '', end = ''] = value.split(',');
			const t = new Date(strCell).getTime();
			if (strCell === '' || Number.isNaN(t)) return false;
			if (start && t < new Date(start).getTime()) return false;
			if (end && t >= new Date(end).getTime() + 86_400_000) return false;
			return true;
		}
		default:
			return true;
	}
}

export function defaultSort<T>(
	rows: T[],
	sortBy: string,
	sortDir: 'asc' | 'desc'
): T[] {
	const sorted = [...rows].sort((a, b) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const av = (a as any)[sortBy];
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const bv = (b as any)[sortBy];
		if (av == null && bv == null) return 0;
		if (av == null) return -1;
		if (bv == null) return 1;
		if (typeof av === 'number' && typeof bv === 'number') return av - bv;
		// `numeric` matters because ids/codes arrive as strings: without it a "Kode"
		// column sorts 1, 10, 100, 2 instead of 1, 2, ... 10.
		return String(av).localeCompare(String(bv), 'id', { numeric: true, sensitivity: 'base' });
	});
	return sortDir === 'desc' ? sorted.reverse() : sorted;
}

/**
 * Reads the standard `page`/`pageSize`/`search`/`sortBy`/`sortDir` query params plus any
 * per-column filters (`f_<columnKey>=value`, set by the DataTable's Excel-style column
 * filter dropdowns) into a {@link PaginationParams}. Used by every list page's `load`.
 *
 * A page with a second grid gives it a `prefix` (the grid's own `paramPrefix`, e.g. `out_`) so
 * the two keep their search, sort, filters and page apart in the one URL: `out_page`,
 * `out_search`, `out_f_<columnKey>`. The first grid has none.
 */
export function parseTableParams(url: URL, prefix = '', defaultPageSize = 20): PaginationParams {
	const get = (name: string) => url.searchParams.get(prefix + name);

	const filters: Record<string, string> = {};
	for (const [key, value] of url.searchParams.entries()) {
		if (key.startsWith(`${prefix}f_`) && value) filters[key.slice(prefix.length + 2)] = value;
	}

	// `focus` only steers paging until the user navigates pages themselves.
	const hasExplicitPage = url.searchParams.has(`${prefix}page`);

	return {
		page: Number(get('page') ?? 1),
		pageSize: Number(get('pageSize') ?? defaultPageSize),
		search: get('search') ?? undefined,
		sortBy: get('sortBy') ?? undefined,
		sortDir: (get('sortDir') as 'asc' | 'desc' | null) ?? undefined,
		filters: Object.keys(filters).length > 0 ? filters : undefined,
		focusId: !hasExplicitPage ? (get('focus') ?? undefined) : undefined
	};
}

/**
 * The most rows one export returns. Customer — the biggest list — is 17.6k; this leaves room
 * without letting one click pull an unbounded table into the browser.
 */
export const MAX_EXPORT_ROWS = 50_000;

/** `parseTableParams` for an export: same search, filters and sort, everything on one page. */
export function parseExportParams(url: URL): PaginationParams {
	return { ...parseTableParams(url), page: 1, pageSize: MAX_EXPORT_ROWS, focusId: undefined };
}

/**
 * `parseTableParams` for a list of one day's transactions (a few hundred rows at most): the
 * same search, filters and sort, but every row on one page — the grid scrolls instead of paging
 * (`paged={false}` on the DataTable), so typing down the rows never stops at the end of a page.
 */
export function parseDayParams(url: URL): PaginationParams {
	return parseExportParams(url);
}
