/**
 * SQL counterpart of `matchesFilterToken` in `./paginate`.
 *
 * Small lists (Supplier, Divisi, Users) are filtered in memory; tables big enough to page in
 * SQL cannot do that, because filtering after `OFFSET/FETCH` would only ever examine the
 * twenty rows already on screen. This turns the same column-filter tokens the DataTable
 * produces into a parameterised `WHERE`.
 *
 * Keep the two in step: every operator handled there is handled here, with the same meaning
 * — including treating NULL as an empty string, which is what the JS version does when it
 * coerces a null cell before comparing.
 */

import { DISTINCT_LIMIT, decodeOneOfValues, type DistinctResult } from '$lib/table-filter';

/** Maps a DataTable column key to the SQL expression it filters on. */
export type SqlColumnMap = Record<string, string>;

export interface SqlFilter {
	clauses: string[];
	params: Record<string, unknown>;
}

/**
 * `%`, `_` and `[` are wildcards to LIKE but plain characters to `String.includes`, so they
 * are escaped to keep a search for "50%" from matching everything. Pair with `ESCAPE '\'`.
 */
function escapeLike(value: string): string {
	return value.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
}

/** Written out rather than inlined: the backslash has to survive into the SQL text. */
const ESCAPE_CLAUSE = " ESCAPE '\\'";

export function buildFilterSql(
	filters: Record<string, string> | undefined,
	columnMap: SqlColumnMap
): SqlFilter {
	const clauses: string[] = [];
	const params: Record<string, unknown> = {};
	if (!filters) return { clauses, params };

	let n = 0;
	/** Registers a value and returns its parameter reference. */
	const bind = (value: unknown): string => {
		const name = `flt${n++}`;
		params[name] = value;
		return `@${name}`;
	};

	for (const [key, token] of Object.entries(filters)) {
		// An unmapped key is ignored rather than rejected: column names must only ever come
		// from this map, never from the query string, which is what keeps it injection-safe.
		const col = columnMap[key];
		if (!col || !token) continue;

		const sep = token.indexOf(':');
		const op = sep === -1 ? 'in' : token.slice(0, sep);
		const value = sep === -1 ? token : token.slice(sep + 1);
		const text = `ISNULL(CONVERT(nvarchar(4000), ${col}), '')`;

		switch (op) {
			case 'in': {
				const options = value
					.split(',')
					.map((v) => v.trim())
					.filter(Boolean);
				// No options means "no restriction", same as the in-memory version.
				if (options.length === 0) break;
				const ors = options.map(
					(v) => `${text} LIKE ${bind(`%${escapeLike(v)}%`)}${ESCAPE_CLAUSE}`
				);
				clauses.push(`(${ors.join(' OR ')})`);
				break;
			}
			case 'oneof': {
				// Exact match against the ticked options, unlike `in` which is a substring test.
				// Values are URI-encoded in the token (see $lib/table-filter), and an empty one is
				// a real choice — "(Kosong)" — which `text` already maps NULL onto.
				const options = decodeOneOfValues(value);
				if (options.length === 0) break;
				clauses.push(`${text} IN (${options.map((v) => bind(v)).join(', ')})`);
				break;
			}
			case 'contains':
				clauses.push(`${text} LIKE ${bind(`%${escapeLike(value)}%`)}${ESCAPE_CLAUSE}`);
				break;
			case 'notcontains':
				clauses.push(`${text} NOT LIKE ${bind(`%${escapeLike(value)}%`)}${ESCAPE_CLAUSE}`);
				break;
			case 'startswith':
				clauses.push(`${text} LIKE ${bind(`${escapeLike(value)}%`)}${ESCAPE_CLAUSE}`);
				break;
			case 'endswith':
				clauses.push(`${text} LIKE ${bind(`%${escapeLike(value)}`)}${ESCAPE_CLAUSE}`);
				break;
			case 'eq':
				clauses.push(`${text} = ${bind(value)}`);
				break;
			case 'neq':
				clauses.push(`${text} <> ${bind(value)}`);
				break;
			case 'empty':
				clauses.push(`LTRIM(RTRIM(${text})) = ''`);
				break;
			case 'notempty':
				clauses.push(`LTRIM(RTRIM(${text})) <> ''`);
				break;
			case 'gt':
				clauses.push(`TRY_CONVERT(float, ${col}) > ${bind(Number(value))}`);
				break;
			case 'gte':
				clauses.push(`TRY_CONVERT(float, ${col}) >= ${bind(Number(value))}`);
				break;
			case 'lt':
				clauses.push(`TRY_CONVERT(float, ${col}) < ${bind(Number(value))}`);
				break;
			case 'lte':
				clauses.push(`TRY_CONVERT(float, ${col}) <= ${bind(Number(value))}`);
				break;
			// Either side may be empty: only a minimum, or only a maximum. Both ends count.
			case 'nbetween': {
				const [min = '', max = ''] = value.split(',');
				const num = `TRY_CONVERT(float, ${col})`;
				if (min !== '' && Number.isFinite(Number(min))) clauses.push(`${num} >= ${bind(Number(min))}`);
				if (max !== '' && Number.isFinite(Number(max))) clauses.push(`${num} <= ${bind(Number(max))}`);
				break;
			}
			// datetime2, not datetime: the values arrive as 'YYYY-MM-DD' text, which datetime parses
			// according to the session's DATEFORMAT (a `dmy` login reads 2026-03-02 as 3 February),
			// while datetime2 always reads it as ISO.
			case 'before':
				clauses.push(`TRY_CONVERT(datetime2, ${col}) < TRY_CONVERT(datetime2, ${bind(value)})`);
				break;
			case 'after':
				clauses.push(`TRY_CONVERT(datetime2, ${col}) > TRY_CONVERT(datetime2, ${bind(value)})`);
				break;
			// A day range: the end day counts whole (a 15:30 timestamp on it is in), and either side
			// may be left empty — from that day on, or up to it. An empty side bound as '' would read
			// as 1900-01-01.
			case 'dbetween': {
				const [start = '', end = ''] = value.split(',');
				const cell = `TRY_CONVERT(datetime2, ${col})`;
				if (start) clauses.push(`${cell} >= TRY_CONVERT(datetime2, ${bind(start)})`);
				if (end) clauses.push(`${cell} < DATEADD(day, 1, TRY_CONVERT(datetime2, ${bind(end)}))`);
				break;
			}
			default:
				// Unknown operator matches everything, mirroring the in-memory default.
				break;
		}
	}

	return { clauses, params };
}

/** A term without its trailing direction, whitespace-normalised, for comparing expressions. */
function orderTermExpr(term: string): string {
	return term.replace(/\s+(ASC|DESC)\s*$/i, '').replace(/\s+/g, ' ').trim();
}

/**
 * The ORDER BY for a SQL-paged list: the column the user sorted on, followed by tie-breakers
 * that keep row order stable from one page to the next.
 *
 * A tie-breaker naming the column already being sorted on is dropped. SQL Server rejects the
 * same expression twice in one ORDER BY ("A column has been specified more than once"), and
 * because the tie-breakers are usually the list's natural key or its default sort, sorting by
 * exactly that column — Kode on the customer grid, Produk on the product tabs — is the one
 * case guaranteed to hit it.
 *
 * Like the filters, the column only ever comes from `map`, never from the request.
 */
export function buildOrderBy(options: {
	map: SqlColumnMap;
	sortBy?: string;
	sortDir?: 'asc' | 'desc';
	/** Appended after the sort column to make the order deterministic. */
	tieBreakers: string[];
	/** Used when nothing is sorted; defaults to `tieBreakers`. */
	unsorted?: string[];
}): string {
	const col = options.sortBy ? options.map[options.sortBy] : undefined;
	if (!col) return (options.unsorted ?? options.tieBreakers).join(', ');

	const dir = options.sortDir === 'desc' ? 'DESC' : 'ASC';
	const sorted = orderTermExpr(col);
	const rest = options.tieBreakers.filter((term) => orderTermExpr(term) !== sorted);
	return [`${col} ${dir}`, ...rest].join(', ');
}

/**
 * The distinct values of one column, for the checklist in its header menu.
 *
 * On a SQL-paged list the page in the browser holds twenty rows, so a checklist built from them
 * offers twenty-odd values out of thousands. This asks the table itself, under the same `from`
 * and `where` as the list — the caller passes the list's search and every *other* column's
 * filter, so the choices narrow the way they do in a spreadsheet, without a column's own filter
 * hiding the values you might want to add back.
 *
 * Values are the same `ISNULL(CONVERT(nvarchar(4000), expr), '')` text that the `oneof` filter
 * compares against, so whatever is ticked matches exactly.
 *
 * Order: the empty value first, then numbers sorted as numbers (9 before 10), then text. Empty
 * leads rather than trails because the list is capped — on a column with more values than the
 * cap, a trailing "(Kosong)" is exactly the one entry that gets cut. The explicit grouping
 * matters for the rest too: text doesn't convert to float, and SQL Server would otherwise sort
 * those NULLs ahead of every number.
 */
/**
 * `d.v` holds only digits, dots and minus signs, and converts. The character test comes first
 * because `TRY_CONVERT(float, …)` alone also accepts "1E5" — an address here, not 100000.
 */
const NUMERIC_TEXT = `d.v NOT LIKE '%[^0-9.-]%' AND TRY_CONVERT(float, d.v) IS NOT NULL`;

export function buildDistinctQuery(options: {
	expr: string;
	/** `FROM … JOIN …` of the list query. */
	from: string;
	/** The list's WHERE conditions, without the keyword. */
	where: string[];
	bound: Record<string, unknown>;
	/** Narrows the values themselves — what the user types in the checklist's search box. */
	q?: string;
	limit?: number;
}): { sql: string; bound: Record<string, unknown> } {
	const text = `ISNULL(CONVERT(nvarchar(4000), ${options.expr}), '')`;
	const bound: Record<string, unknown> = {
		...options.bound,
		distinctLimit: options.limit ?? DISTINCT_LIMIT
	};
	const where = [...options.where];

	const q = options.q?.trim();
	if (q) {
		bound.distinctQ = `%${escapeLike(q)}%`;
		where.push(`${text} LIKE @distinctQ${ESCAPE_CLAUSE}`);
	}

	const sql = `SELECT d.v AS value, COUNT(*) OVER() AS total
		FROM (
			SELECT DISTINCT ${text} AS v
			${options.from}
			${where.length ? `WHERE ${where.join(' AND ')}` : ''}
		) d
		ORDER BY
			CASE WHEN d.v = '' THEN 0 WHEN ${NUMERIC_TEXT} THEN 1 ELSE 2 END,
			CASE WHEN ${NUMERIC_TEXT} THEN TRY_CONVERT(float, d.v) END,
			d.v
		OFFSET 0 ROWS FETCH NEXT @distinctLimit ROWS ONLY`;

	return { sql, bound };
}

export function toDistinctResult(
	rows: { value: string; total: number | string }[],
	limit: number = DISTINCT_LIMIT
): DistinctResult {
	const total = Number(rows[0]?.total ?? 0);
	return {
		options: rows.map((r) => ({ value: r.value })),
		total,
		truncated: total > limit
	};
}
