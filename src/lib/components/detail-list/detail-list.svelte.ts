import type { PaginatedResult } from '$lib/types';
import type { DistinctResult } from '$lib/table-filter';
import { readDetailState, writeDetailState } from '$lib/grid-state';

/**
 * Shared paging/search state for grids that read one page at a time from their own endpoint —
 * the three product tabs on a customer, and the prices of a Tipe Harga.
 *
 * They all read one page at a time from their own endpoint rather than travelling with the
 * customer form: a single customer can hold over a thousand special-price rows. Nothing is
 * fetched until a tab is actually opened, so the form stays as quick as it was.
 *
 * Search, sort, filters, extras and page are kept per endpoint for the browser tab's session
 * (`$lib/grid-state`), so the grid is as it was left when its page is opened again.
 */
export function createDetailList<T>(endpoint: string) {
	let rows = $state<T[]>([]);
	let total = $state(0);
	let page = $state(1);
	let pageSize = $state(20);
	let search = $state('');
	let loading = $state(false);
	let loaded = $state(false);
	let error = $state('');
	/** Extra query params a tab needs — the market list passes its as-of date here. */
	let extra = $state<Record<string, string>>({});
	/** Column sort + per-column filter tokens, same shape the DataTable toolbar produces
	 *  (`f_<key>=<token>`) — the repository's `SqlColumnMap` on the other end already speaks
	 *  this format, so nothing new was needed server-side. */
	let sortBy = $state('');
	let sortDir = $state<'asc' | 'desc'>('asc');
	let filters = $state<Record<string, string>>({});

	let timer: ReturnType<typeof setTimeout> | undefined;
	// Only the newest response may paint; a slow early page must not overwrite a later one.
	let seq = 0;

	/**
	 * Takes back where the grid was left, once, before the first thing that reads or changes the
	 * state — always in the browser (loads and changes only happen there), and never during the
	 * first render, so what the server rendered still matches when the page hydrates.
	 */
	let restored = false;
	function restoreOnce() {
		if (restored) return;
		restored = true;
		const saved = readDetailState(endpoint);
		if (!saved) return;
		if (typeof saved.page === 'number' && saved.page >= 1) page = Math.floor(saved.page);
		if (typeof saved.search === 'string') search = saved.search;
		if (typeof saved.sortBy === 'string') sortBy = saved.sortBy;
		if (saved.sortDir === 'asc' || saved.sortDir === 'desc') sortDir = saved.sortDir;
		if (saved.filters && typeof saved.filters === 'object') filters = { ...saved.filters };
		if (saved.extra && typeof saved.extra === 'object') extra = { ...saved.extra };
	}

	/** The query for one page under the current search, sort, filters and extras. */
	function pageParams(pageNo: number, size: number): URLSearchParams {
		const params = new URLSearchParams({ page: String(pageNo), pageSize: String(size), ...extra });
		if (search.trim()) params.set('search', search.trim());
		if (sortBy) {
			params.set('sortBy', sortBy);
			params.set('sortDir', sortDir);
		}
		for (const [key, token] of Object.entries(filters)) {
			if (token) params.set(`f_${key}`, token);
		}
		return params;
	}

	async function load() {
		restoreOnce();
		writeDetailState(endpoint, { page, search, sortBy, sortDir, filters, extra });
		const mine = ++seq;
		loading = true;
		error = '';
		try {
			const res = await fetch(`${endpoint}?${pageParams(page, pageSize)}`);
			if (!res.ok) throw new Error(`Gagal memuat (${res.status})`);
			const data = (await res.json()) as PaginatedResult<T>;
			if (mine !== seq) return;
			rows = data.rows;
			total = data.total;
			pageSize = data.pageSize;
			loaded = true;
		} catch (err) {
			if (mine === seq) {
				rows = [];
				total = 0;
				error = err instanceof Error ? err.message : 'Gagal memuat data.';
			}
		} finally {
			if (mine === seq) loading = false;
		}
	}

	/**
	 * A column's filter checklist values, from the whole list rather than the page in hand.
	 * Scoped like the list — search, as-of date, every other column's filter — but not the
	 * column's own filter, so values already filtered out can still be ticked back on.
	 */
	async function loadDistinct(column: string, q: string): Promise<DistinctResult> {
		const params = new URLSearchParams({ ...extra, distinct: column });
		if (q.trim()) params.set('q', q.trim());
		if (search.trim()) params.set('search', search.trim());
		for (const [key, token] of Object.entries(filters)) {
			if (token && key !== column) params.set(`f_${key}`, token);
		}
		const res = await fetch(`${endpoint}?${params}`);
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		return (await res.json()) as DistinctResult;
	}

	return {
		get rows() {
			return rows;
		},
		get total() {
			return total;
		},
		get page() {
			return page;
		},
		get pageSize() {
			return pageSize;
		},
		get totalPages() {
			return Math.max(1, Math.ceil(total / pageSize));
		},
		get search() {
			return search;
		},
		get sortBy() {
			return sortBy;
		},
		get sortDir() {
			return sortDir;
		},
		get filters() {
			return filters;
		},
		get extra() {
			return extra;
		},
		get loading() {
			return loading;
		},
		get loaded() {
			return loaded;
		},
		get error() {
			return error;
		},

		/** Called when a tab is opened; does nothing on later visits. */
		ensureLoaded() {
			if (!loaded && !loading) void load();
		},
		reload: load,
		loadDistinct,
		/**
		 * Every row the grid is narrowed down to — not just the page on screen — for Export.
		 * Capped like the main grids' export (`MAX_EXPORT_ROWS`).
		 */
		async fetchAll(limit = 50_000): Promise<T[]> {
			const res = await fetch(`${endpoint}?${pageParams(1, limit)}`);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return ((await res.json()) as PaginatedResult<T>).rows;
		},
		// Each change first takes back the saved state, so the change lands on top of it rather
		// than being overwritten by it on the load that follows.
		goToPage(next: number) {
			restoreOnce();
			page = Math.max(1, next);
			void load();
		},
		setSearch(value: string) {
			restoreOnce();
			search = value;
			page = 1;
			if (timer) clearTimeout(timer);
			timer = setTimeout(() => void load(), 300);
		},
		setExtra(next: Record<string, string>) {
			restoreOnce();
			extra = next;
			page = 1;
			void load();
		},
		setSort(key: string, dir: 'asc' | 'desc') {
			restoreOnce();
			sortBy = key;
			sortDir = dir;
			page = 1;
			void load();
		},
		setFilter(key: string, token: string) {
			restoreOnce();
			const next = { ...filters };
			if (token) next[key] = token;
			else delete next[key];
			filters = next;
			page = 1;
			void load();
		},
		clearFilters() {
			restoreOnce();
			filters = {};
			page = 1;
			void load();
		}
	};
}
