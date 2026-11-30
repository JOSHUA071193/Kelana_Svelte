export interface DataTableColumn {
	key: string;
	label: string;
	sortable?: boolean;
	class?: string;
	align?: 'left' | 'right' | 'center';
	/** Adds a header dropdown (sort + advanced filter + checklist) to this column. 'text' = free substring search plus type-aware advanced conditions; 'select' = checklist of `filterOptions` only (no advanced conditions, since the value set is already an enum). */
	filter?: 'text' | 'select';
	filterOptions?: { value: string; label: string }[];
	/** Data type driving sort labels and which advanced filter conditions are offered. Defaults to 'text'. */
	type?: 'text' | 'number' | 'date';
	/** Can be hidden via the column chooser. Default true for any column with a label — set false to always keep it visible (e.g. the row's identity column). */
	hideable?: boolean;
	/** Offered as a "Group by" option. Grouping is applied client-side over the raw value at this column's key. */
	groupable?: boolean;
	/** Shows a computed value for this column in the group headers and the grand-total footer row. */
	aggregate?: 'sum' | 'avg' | 'count';
	/** Formats the raw row value at this column's key for aggregate display and CSV export (e.g. mapping an id to a label). Falls back to the raw value. */
	format?: (value: unknown) => string;
}
