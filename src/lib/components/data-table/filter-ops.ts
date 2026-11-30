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
	number: [
		{ value: 'eq', label: 'Equals', needsValue: true },
		{ value: 'neq', label: 'Does Not Equal', needsValue: true },
		{ value: 'gt', label: 'Greater Than', needsValue: true },
		{ value: 'gte', label: 'Greater Than or Equal', needsValue: true },
		{ value: 'lt', label: 'Less Than', needsValue: true },
		{ value: 'lte', label: 'Less Than or Equal', needsValue: true },
		{ value: 'nbetween', label: 'Between', needsValue: true, range: true }
	],
	date: [
		{ value: 'before', label: 'Before', needsValue: true },
		{ value: 'after', label: 'After', needsValue: true },
		{ value: 'dbetween', label: 'Between', needsValue: true, range: true }
	]
};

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
		const [a, b] = value.split(',');
		return `${label} ${formatValue(a)} - ${formatValue(b)}`;
	}
	return `${label} ${formatValue(value)}`;
}
