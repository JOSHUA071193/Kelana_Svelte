import { formatDate, formatNumber } from '$lib/format';
import type { DataTableColumn } from './types';
import { decodeOneOfValues } from '$lib/table-filter';

export type ColumnDataType = 'text' | 'number' | 'date';

export interface FilterOp {
	value: string;
	label: string;
	needsValue: boolean;
	/** Needs two inputs (a range) instead of one. */
	range?: boolean;
}

/** [ascending label, descending label], worded per data type like CodeOnTime's grid header menu. */
export const SORT_LABELS: Record<ColumnDataType, [string, string]> = {
	text: ['Ascending', 'Descending'],
	number: ['Smallest on Top', 'Largest on Top'],
	date: ['Earliest on Top', 'Latest on Top']
};

export const FILTER_SECTION_LABEL: Record<ColumnDataType, string> = {
	text: 'Text Filters',
	number: 'Number Filters',
	date: 'Date Filters'
};

/** Advanced filter conditions offered per data type. Enum-like 'select' columns skip these entirely (see column-header-menu.svelte) — a predefined option list doesn't need "contains"/"greater than". */
export const FILTER_OPS: Record<ColumnDataType, FilterOp[]> = {
	text: [
		{ value: 'contains', label: 'Contains', needsValue: true },
		{ value: 'notcontains', label: 'Does Not Contain', needsValue: true },
		{ value: 'eq', label: 'Equals', needsValue: true },
		{ value: 'neq', label: 'Does Not Equal', needsValue: true },
		{ value: 'startswith', label: 'Starts With', needsValue: true },
		{ value: 'endswith', label: 'Ends With', needsValue: true },
		{ value: 'empty', label: 'Is Empty', needsValue: false },
		{ value: 'notempty', label: 'Is Not Empty', needsValue: false }
	],
	// Between first: a qty / amount column is filtered by a range of values most of the time.
	number: [
		{ value: 'nbetween', label: 'Between (rentang nilai)', needsValue: true, range: true },
		{ value: 'eq', label: 'Equals', needsValue: true },
		{ value: 'neq', label: 'Does Not Equal', needsValue: true },
		{ value: 'gt', label: 'Greater Than', needsValue: true },
		{ value: 'gte', label: 'Greater Than or Equal', needsValue: true },
		{ value: 'lt', label: 'Less Than', needsValue: true },
		{ value: 'lte', label: 'Less Than or Equal', needsValue: true }
	],
	// Between first: a date range is what a date column is filtered by most of the time.
	date: [
		{ value: 'dbetween', label: 'Between (rentang tanggal)', needsValue: true, range: true },
		{ value: 'before', label: 'Before', needsValue: true },
		{ value: 'after', label: 'After', needsValue: true }
	]
};

/**
 * Whether a column's header menu offers a filter. A date column always does — its Date Filters
 * (range / before / after) need no setup from the page and no checklist — so every grid's date
 * columns can be filtered by range without each page opting in. A sortable number column does
 * too (value range / greater than / …): being sortable means the server's column map already
 * knows its SQL expression, which is the same map the filter uses.
 */
export function hasColumnFilter(column: Pick<DataTableColumn, 'filter' | 'type' | 'sortable'>): boolean {
	return !!column.filter || column.type === 'date' || (column.type === 'number' && !!column.sortable);
}

/** Local-calendar ISO date (YYYY-MM-DD) — `toISOString` would shift it a day in UTC+7. */
function isoDay(d: Date): string {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** One-click date ranges in a date column's filter menu: [label, () => [start, end]]. */
export const DATE_RANGE_PRESETS: { label: string; range: () => [string, string] }[] = [
	{
		label: 'Hari ini',
		range: () => {
			const t = new Date();
			return [isoDay(t), isoDay(t)];
		}
	},
	{
		label: '7 hari terakhir',
		range: () => {
			const t = new Date();
			return [isoDay(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 6)), isoDay(t)];
		}
	},
	{
		label: 'Bulan ini',
		range: () => {
			const t = new Date();
			return [isoDay(new Date(t.getFullYear(), t.getMonth(), 1)), isoDay(new Date(t.getFullYear(), t.getMonth() + 1, 0))];
		}
	},
	{
		label: 'Bulan lalu',
		range: () => {
			const t = new Date();
			return [isoDay(new Date(t.getFullYear(), t.getMonth() - 1, 1)), isoDay(new Date(t.getFullYear(), t.getMonth(), 0))];
		}
	},
	{
		label: 'Tahun ini',
		range: () => {
			const y = new Date().getFullYear();
			return [`${y}-01-01`, `${y}-12-31`];
		}
	}
];

/** A token with no `op:` prefix is the legacy/checklist format — a plain comma-separated OR list. */
export function decodeToken(token: string): { op: string; value: string } {
	const sep = token.indexOf(':');
	if (sep === -1) return { op: 'in', value: token };
	return { op: token.slice(0, sep), value: token.slice(sep + 1) };
}

/** One-line human-readable summary of an active filter token, for the active-filter chip row. */
export function describeToken(column: DataTableColumn, token: string): string {
	const type = column.type ?? 'text';
	const { op, value } = decodeToken(token);
	const formatValue = (raw: string) => {
		// An option list may name the empty value itself ("Tanpa Divisi"), so it's asked first.
		const option = column.filterOptions?.find((o) => o.value === raw);
		if (option) return option.label;
		if (raw === '') return '(Kosong)';
		if (column.filterOptions) return raw;
		if (column.format) return column.format(type === 'number' ? Number(raw) : raw);
		if (type === 'date') return formatDate(raw);
		if (type === 'number') return formatNumber(Number(raw));
		return raw;
	};
	if (op === 'oneof') return decodeOneOfValues(value).map(formatValue).join(', ');
	if (op === 'in') {
		return value
			.split(',')
			.map((v) => formatValue(v))
			.join(', ');
	}
	const opDef = FILTER_OPS[type].find((o) => o.value === op);
	const label = opDef?.label ?? op;
	if (!opDef?.needsValue) return label;
	if (opDef.range) {
		const [a = '', b = ''] = value.split(',');
		// A range may be open on one side (only "Dari" or only "Sampai" filled).
		if (op === 'dbetween') {
			if (a && !b) return `Mulai ${formatValue(a)}`;
			if (!a && b) return `Sampai ${formatValue(b)}`;
			return `${formatValue(a)} s/d ${formatValue(b)}`;
		}
		if (op === 'nbetween') {
			if (a && !b) return `≥ ${formatValue(a)}`;
			if (!a && b) return `≤ ${formatValue(b)}`;
			return `${formatValue(a)} s/d ${formatValue(b)}`;
		}
		return `${label} ${formatValue(a)} - ${formatValue(b)}`;
	}
	return `${label} ${formatValue(value)}`;
}
