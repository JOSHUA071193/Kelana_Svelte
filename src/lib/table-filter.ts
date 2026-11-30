/**
 * Shared between the browser (the column header menu) and the server (the SQL and in-memory
 * filters), so both sides agree on how a checklist selection is written into the URL.
 *
 * A checklist filter is `oneof:` followed by the ticked values, comma-separated. Each value is
 * URI-encoded first: a value containing a comma — an address like "Jl. Kebon Jeruk, RT 2" —
 * would otherwise split into two meaningless fragments. Enum values such as `active` encode to
 * themselves, so tokens written before this change still read back the same.
 */

/** Stands in for the empty value, which would otherwise be indistinguishable from "nothing ticked". */
const EMPTY_VALUE = '__empty__';

export function encodeOneOf(values: string[]): string {
	return 'oneof:' + values.map((v) => (v === '' ? EMPTY_VALUE : encodeURIComponent(v))).join(',');
}

/** The values of a `oneof:` token (without the prefix). An empty token means no restriction. */
export function decodeOneOfValues(value: string): string[] {
	if (value === '') return [];
	return value.split(',').map((part) => {
		if (part === EMPTY_VALUE) return '';
		try {
			return decodeURIComponent(part);
		} catch {
			// A token hand-typed into the URL with a stray `%` — use it as written.
			return part;
		}
	});
}

/** A filter set with one column left out — distinct values for a column ignore that column's own filter. */
export function withoutFilter(
	filters: Record<string, string> | undefined,
	key: string
): Record<string, string> | undefined {
	if (!filters || !(key in filters)) return filters;
	const { [key]: _omitted, ...rest } = filters;
	return rest;
}

export interface DistinctOption {
	/** Exactly what the filter matches on. */
	value: string;
}

export interface DistinctResult {
	options: DistinctOption[];
	/** Distinct values in total, before the limit. */
	total: number;
	/** More values exist than were returned — the user should narrow with the search box. */
	truncated: boolean;
}

/** How many distinct values one request returns; a checklist longer than this is not usable anyway. */
export const DISTINCT_LIMIT = 500;

/**
 * A DataTable `loadColumnOptions` that asks `endpoint` (a list's `/distinct` route) for a
 * column's checklist values over the whole list rather than the page on screen.
 *
 * The grid's current search and filters — read from its URL at call time — go along so the
 * choices narrow like a spreadsheet's; the column's own filter is dropped on the server, and
 * paging, sort and grouping don't change which values exist, so they're left off.
 */
export function distinctLoader(
	endpoint: string,
	currentSearch: () => string
): (column: string, q: string) => Promise<DistinctResult> {
	return async (column, q) => {
		const params = new URLSearchParams(currentSearch());
		for (const key of ['page', 'pageSize', 'sortBy', 'sortDir', 'focus', 'groupBy']) params.delete(key);
		params.set('column', column);
		if (q.trim()) params.set('q', q.trim());
		const res = await fetch(`${endpoint}?${params}`);
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		return (await res.json()) as DistinctResult;
	};
}

/**
 * A DataTable `loadExportRows` that asks `endpoint` (a list's `/export` route) for every row
 * under the grid's current search, filters and sort — not just the page on screen, which is
 * all the table itself holds for a list paged on the server.
 */
export function exportLoader<T>(endpoint: string, currentSearch: () => string): () => Promise<T[]> {
	return async () => {
		const params = new URLSearchParams(currentSearch());
		for (const key of ['page', 'pageSize', 'focus', 'groupBy']) params.delete(key);
		const res = await fetch(`${endpoint}?${params}`);
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		return (await res.json()) as T[];
	};
}
