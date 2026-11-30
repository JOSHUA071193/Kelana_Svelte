export interface PaginationParams {
	page: number;
	pageSize: number;
	search?: string;
	sortBy?: string;
	sortDir?: 'asc' | 'desc';
	/** Per-column filter values, keyed by column key. A value is a comma-separated list (OR'd) for multi-select filters, or a single substring for text filters. */
	filters?: Record<string, string>;
	/** After add/edit, jump to whichever page holds the row with this `id` and let the UI flag it. Ignored once the user picks a page explicitly. */
	focusId?: string;
}

export interface PaginatedResult<T> {
	rows: T[];
	total: number;
	page: number;
	pageSize: number;
	totalPages: number;
}

export type EntityStatus = 'active' | 'inactive';
