<script lang="ts" generics="T">
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState, navigating } from '$app/state';
	import { browser } from '$app/environment';
	import { onMount, untrack } from 'svelte';
	import {
		EMPTY_GRID_PREFS,
		gridScope,
		readGridPrefsCookie,
		takeLegacyGridPrefs,
		writeGridPrefsCookie,
		type GridPrefs
	} from '$lib/grid-prefs';
	import { rememberPageQuery } from '$lib/grid-state';
	import { Input } from '$lib/components/ui/input';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import * as Select from '$lib/components/ui/select';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { TableBody, TableHead, TableHeader, TableFooter, TableRow, TableCell } from '$lib/components/ui/table';
	import DataTablePagination from './data-table-pagination.svelte';
	import ColumnHeaderMenu from './column-header-menu.svelte';
	import ColumnChooser from './column-chooser.svelte';
	import { describeToken, hasColumnFilter } from './filter-ops';
	import { tableDensity, initTableDensity, setTableDensity } from '$lib/table-density.svelte';
	import type { DistinctResult } from '$lib/table-filter';
	import SearchIcon from '@lucide/svelte/icons/search';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Rows3 from '@lucide/svelte/icons/rows-3';
	import Rows4 from '@lucide/svelte/icons/rows-4';
	import Download from '@lucide/svelte/icons/download';
	import FileSpreadsheet from '@lucide/svelte/icons/file-spreadsheet';
	import FileText from '@lucide/svelte/icons/file-text';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Pin from '@lucide/svelte/icons/pin';
	import GripVertical from '@lucide/svelte/icons/grip-vertical';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
	import X from '@lucide/svelte/icons/x';
	import { cn } from '$lib/utils';
	import { toast } from '$lib/components/ui/sonner';
	import type { DataTableColumn } from './types';
	import type { Snippet } from 'svelte';
	import { tick } from 'svelte';

	let {
		columns: columnsProp,
		rows,
		page,
		pageSize,
		total,
		totalPages,
		searchPlaceholder = 'Cari...',
		emptyMessage = 'Tidak ada data yang cocok.',
		toolbar,
		toolbarStart,
		row,
		headerCells,
		pageSizes,
		paramPrefix = '',
		loadColumnOptions,
		loadExportRows,
		totals,
		autoFit = false,
		paged = true
	}: {
		columns: DataTableColumn[];
		rows: T[];
		page: number;
		pageSize: number;
		total: number;
		totalPages: number;
		searchPlaceholder?: string;
		emptyMessage?: string;
		toolbar?: Snippet;
		toolbarStart?: Snippet;
		row: Snippet<[T]>;
		/**
		 * Header content for columns that need more than a label, by column key — e.g. a
		 * select-all checkbox over a column of row checkboxes. Such a column gets no sort/filter menu.
		 */
		headerCells?: Record<string, Snippet>;
		/**
		 * Rows-per-page choices in the pager (default 10 / 20 / 50 / 100). A grid whose page size is
		 * fixed on the server passes just that one, so the dropdown doesn't offer a size that is ignored.
		 */
		pageSizes?: number[];
		/**
		 * For a page with a second grid: this grid's search, sort, filters and page travel in the URL as
		 * `<prefix>search`, `<prefix>page`, `<prefix>f_<column>`…, and its column layout in a cookie of its
		 * own, so the two don't disturb each other. The page's `load` reads them with
		 * `parseTableParams(url, prefix)`. The first grid leaves it empty.
		 */
		paramPrefix?: string;
		/**
		 * For lists paged on the server: where a column's filter checklist gets its values. Without
		 * it the checklist is built from `rows`, which is right for a list loaded whole and wrong for
		 * a page of twenty — it would only offer the values that happen to be on screen.
		 */
		loadColumnOptions?: (column: string, q: string) => Promise<DistinctResult>;
		/**
		 * For lists paged on the server: every row under the current search, filters and sort, for
		 * Export. Without it Export writes `rows` — the whole list when it's loaded whole, but only
		 * the page on screen when it isn't.
		 */
		loadExportRows?: () => Promise<T[]>;
		/**
		 * For lists paged on the server: the "Total" footer by column key, over every row the search and
		 * filters leave. Without it a column with `aggregate` totals only the rows on this page.
		 */
		totals?: Record<string, number>;
		/**
		 * Start with every column as wide as its content needs (and keep it so as the rows change), until the
		 * user resizes one themselves — then their widths are used and saved as usual. Off by default: the
		 * table keeps its natural layout.
		 */
		autoFit?: boolean;
		/**
		 * Off for a list of one day's transactions, which the server sends whole (`parseDayParams`):
		 * no pager, the rows scroll under the fixed header and footer, so typing down them never
		 * stops at the end of a page. Search, sort, filters and Export work as before.
		 */
		paged?: boolean;
	} = $props();

	// --- Column order -------------------------------------------------------
	// Header cells can be dragged to another place (below). The order is a list of keys saved with
	// the other column prefs; every part of the table below reads `columns`, which is the page's
	// list put in that order, so hiding, freezing, resizing and Export all follow it. The page's own
	// cells in each body row are moved to match (`syncBodyOrder`).
	/** Fixed at the ends: the row checkbox and action columns never move, and nothing moves past them. */
	const isFixedColumn = (c: DataTableColumn) => c.key === 'select' || c.key === 'actions' || !!headerCells?.[c.key];
	// Applied after hydration (the server and the first client render both use the page's order), so
	// what the server sent matches what the browser builds.
	let colOrder = $state<string[]>([]);

	function inOrder(cols: DataTableColumn[], order: string[]): DataTableColumn[] {
		if (order.length === 0) return cols;
		const first = cols.filter((c) => c.key === 'select');
		const last = cols.filter((c) => c.key === 'actions');
		const rest = cols.filter((c) => c.key !== 'select' && c.key !== 'actions');
		const byKey = new Map(rest.map((c) => [c.key, c]));
		const sorted: DataTableColumn[] = [];
		for (const key of order) {
			const c = byKey.get(key);
			if (c) {
				sorted.push(c);
				byKey.delete(key);
			}
		}
		// A column the saved order doesn't know (added since) keeps its place at the end of the movable ones.
		return [...first, ...sorted, ...byKey.values(), ...last];
	}

	const columns = $derived(inOrder(columnsProp, colOrder));

	// The same on the server and in the browser: the column-hiding and freeze <style> rules are
	// keyed on it and are already in the server's HTML, so a random id would stop matching the
	// moment the page hydrated.
	const uid = $props.id();
	const tableId = `dt-${uid}`;

	/**
	 * The column layout this page was left with (`$lib/grid-prefs`). Read before the first render —
	 * from the request's cookie on the server, straight from document.cookie in the browser — so
	 * hidden, resized and frozen columns are right in the first paint instead of changing after it.
	 */
	const pathname = untrack(() => pageState.url.pathname);
	/** URL-param prefix and column-layout scope of this grid; both empty for a page's first grid. */
	const P = untrack(() => paramPrefix);
	const scope = gridScope(P);
	const initialPrefs: GridPrefs =
		(browser
			? readGridPrefsCookie(pathname, scope)
			: untrack(() => {
					const fromServer = (
						pageState.data as {
							gridPrefs?: { path: string; prefs: GridPrefs | null; scoped?: Record<string, GridPrefs | null> };
						}
					).gridPrefs;
					if (fromServer?.path !== pathname) return null;
					return scope ? (fromServer.scoped?.[scope] ?? null) : fromServer.prefs;
				})) ?? EMPTY_GRID_PREFS;

	// Where the list is now, kept for when this page is opened again from the menu or tab bar
	// (`$lib/grid-state`; the app layout points a bare-path navigation back at it).
	$effect(() => {
		const url = pageState.url;
		if (url.pathname === pathname) untrack(() => rememberPageQuery(url));
	});

	let searchValue = $state(pageState.url.searchParams.get(P + 'search') ?? '');
	let searchOpen = $state(!!pageState.url.searchParams.get(P + 'search'));
	let searchInputEl: HTMLInputElement | null = $state(null);
	let searchTimeout: ReturnType<typeof setTimeout> | undefined;
	let isRefreshing = $state(false);
	let isLoading = $derived(navigating.to !== null || isRefreshing);

	function openSearch() {
		searchOpen = true;
		tick().then(() => searchInputEl?.focus());
	}

	function collapseSearchIfEmpty() {
		if (!searchValue) searchOpen = false;
	}

	function clearSearch() {
		searchValue = '';
		if (searchTimeout) clearTimeout(searchTimeout);
		updateParams({ search: undefined, page: 1 });
		searchOpen = false;
	}

	function handleSearchKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			clearSearch();
			searchInputEl?.blur();
		}
	}

	$effect(() => {
		// Ctrl/Cmd+F opens (and focuses) this table's search instead of the browser's own find —
		// skipped while the user is typing somewhere else (a form field, a dialog), so it doesn't
		// steal focus mid-input.
		if (typeof window === 'undefined') return;
		function onKeydown(e: KeyboardEvent) {
			if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'f') return;
			const active = document.activeElement;
			const typingElsewhere =
				active instanceof HTMLElement &&
				active !== searchInputEl &&
				(active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
			if (typingElsewhere) return;
			e.preventDefault();
			openSearch();
		}
		window.addEventListener('keydown', onKeydown);
		return () => window.removeEventListener('keydown', onKeydown);
	});

	$effect(() => {
		initTableDensity();
	});

	async function refreshData() {
		isRefreshing = true;
		try {
			await invalidateAll();
		} finally {
			isRefreshing = false;
		}
	}

	function updateParams(patch: Record<string, string | number | undefined>) {
		const url = new URL(pageState.url);
		for (const [key, value] of Object.entries(patch)) {
			if (value === undefined || value === '') {
				url.searchParams.delete(P + key);
			} else {
				url.searchParams.set(P + key, String(value));
			}
		}
		goto(url, { keepFocus: true, noScroll: true });
	}

	function handleSearchInput(value: string) {
		searchValue = value;
		if (searchTimeout) clearTimeout(searchTimeout);
		searchTimeout = setTimeout(() => {
			updateParams({ search: value || undefined, page: 1 });
		}, 350);
	}

	function setSort(key: string, dir: 'asc' | 'desc') {
		updateParams({ sortBy: key, sortDir: dir, page: 1 });
	}

	function sortDirOf(key: string): 'asc' | 'desc' | null {
		if (pageState.url.searchParams.get(P + 'sortBy') !== key) return null;
		return pageState.url.searchParams.get(P + 'sortDir') === 'desc' ? 'desc' : 'asc';
	}

	let activeFilters = $derived.by(() => {
		const list: { key: string; label: string; value: string }[] = [];
		for (const col of columns) {
			if (!hasColumnFilter(col)) continue;
			const raw = pageState.url.searchParams.get(`${P}f_${col.key}`);
			if (!raw) continue;
			list.push({ key: col.key, label: col.label, value: describeToken(col, raw) });
		}
		return list;
	});

	function filterValue(key: string) {
		return pageState.url.searchParams.get(`${P}f_${key}`) ?? '';
	}

	function setFilter(key: string, value: string) {
		updateParams({ [`f_${key}`]: value || undefined, page: 1 });
	}

	function clearAllFilters() {
		const patch: Record<string, string | number | undefined> = { page: 1 };
		for (const col of columns) {
			if (hasColumnFilter(col)) patch[`f_${col.key}`] = undefined;
		}
		updateParams(patch);
	}

	// --- Group by ---------------------------------------------------------
	const groupableColumns = $derived(columns.filter((c) => c.groupable));
	// Only a column that is still groupable: an old link carrying `groupBy` for a column that no
	// longer offers grouping would otherwise group with no picker left to turn it off.
	let groupByKey = $derived.by(() => {
		const key = pageState.url.searchParams.get(P + 'groupBy') ?? '';
		return groupableColumns.some((c) => c.key === key) ? key : '';
	});

	function setGroupBy(key: string) {
		if (key) {
			// Grouping needs the full filtered result set, not just the current page.
			updateParams({ groupBy: key, page: 1, pageSize: Math.max(total, 1) });
		} else {
			updateParams({ groupBy: undefined, page: 1, pageSize: undefined });
		}
	}

	let collapsedGroups = $state<Set<string>>(new Set());
	function toggleGroup(key: string) {
		const next = new Set(collapsedGroups);
		if (next.has(key)) next.delete(key);
		else next.add(key);
		collapsedGroups = next;
	}

	function aggregateOf(col: DataTableColumn, dataset: T[]): string {
		if (!col.aggregate) return '';
		if (col.aggregate === 'count') {
			return String(dataset.filter((r) => {
				const v = (r as Record<string, unknown>)[col.key];
				return v !== undefined && v !== null && v !== '';
			}).length);
		}
		const nums = dataset.map((r) => Number((r as Record<string, unknown>)[col.key]) || 0);
		const sum = nums.reduce((a, b) => a + b, 0);
		const value = col.aggregate === 'avg' ? (nums.length ? sum / nums.length : 0) : sum;
		return col.format ? col.format(value) : value.toLocaleString('id-ID', { maximumFractionDigits: 1 });
	}

	let groupedRows = $derived.by(() => {
		if (!groupByKey) return null;
		const col = columns.find((c) => c.key === groupByKey);
		if (!col) return null;
		const map = new Map<string, T[]>();
		for (const r of rows) {
			const raw = (r as Record<string, unknown>)[groupByKey];
			const key = raw === undefined || raw === null || raw === '' ? '(Kosong)' : String(raw);
			if (!map.has(key)) map.set(key, []);
			map.get(key)!.push(r);
		}
		const groupLabel = (key: string) =>
			col.filter === 'select' ? (col.filterOptions?.find((o) => o.value === key)?.label ?? key) : key;
		return { col, groups: [...map.entries()].map(([key, items]) => ({ key, label: groupLabel(key), items })) };
	});

	const hasAggregate = $derived(columns.some((c) => c.aggregate));

	// --- Column chooser -----------------------------------------------------
	let hiddenCols = $state<Set<string>>(new Set(initialPrefs.hidden));

	function toggleColumn(key: string, visible: boolean) {
		const next = new Set(hiddenCols);
		if (visible) next.delete(key);
		else next.add(key);
		hiddenCols = next;
		persistPrefs();
	}

	/** Everything the column chooser, resize handles and freeze menu changed, back into the page's cookie. */
	function persistPrefs() {
		writeGridPrefsCookie(
			pathname,
			{
				hidden: [...hiddenCols],
				widths: colWidths,
				freezeLeft: frozenLeftKey,
				freezeRight: frozenRightKey,
				order: colOrder
			},
			scope
		);
	}

	// One-time carry-over from the localStorage keys these lived under before the cookie. Only
	// when this page has no cookie yet, so it can't undo anything chosen since.
	$effect(() => {
		// Only a page's first grid has legacy localStorage keys to carry over.
		if (scope || readGridPrefsCookie(pathname)) return;
		const legacy = takeLegacyGridPrefs(pathname);
		if (!legacy) return;
		hiddenCols = new Set(legacy.hidden);
		colWidths = legacy.widths;
		hasCustomWidths = Object.keys(legacy.widths).length > 0;
		frozenLeftKey = legacy.freezeLeft;
		frozenRightKey = legacy.freezeRight;
		persistPrefs();
	});

	let columnStyle = $derived.by(() => {
		if (hiddenCols.size === 0) return '';
		const rules = columns
			.map((col, i) =>
				hiddenCols.has(col.key)
					? `#${tableId} thead th:nth-child(${i + 1}),#${tableId} tbody td:nth-child(${i + 1}),#${tableId} tfoot td:nth-child(${i + 1}){display:none}`
					: ''
			)
			.filter(Boolean)
			.join('');
		return rules ? `<style>${rules}</style>` : '';
	});

	// --- Column resize ----------------------------------------------------
	// Drag the handle on a header cell's right edge to resize it. The table starts in natural
	// (auto) layout, same as always; the first drag snapshots every column's current natural width
	// into colWidths and switches to a fixed <colgroup> layout, so nothing jumps around — from then
	// on every column has an explicit width, which a <colgroup> applies to the whole column (header
	// + page-authored body cells alike) without needing to touch any page's row markup.
	const MIN_COL_WIDTH = 60;
	let colWidths = $state<Record<string, number>>({ ...initialPrefs.widths });
	/** The widths `autoFit` measured — never saved, and only used while the user has set none of their own. */
	let fitWidths = $state<Record<string, number>>({});
	const effWidths = $derived(Object.keys(colWidths).length > 0 ? colWidths : fitWidths);
	let resizingKey = $state<string | null>(null);
	let resizeStartX = 0;
	let resizeStartWidth = 0;
	// Separate from colWidths itself: colWidths gets a live snapshot the moment a drag starts (so
	// the column visibly resizes as you go), but the "widths were customized" chip should only show
	// once a resize actually finishes — unless a column was already resized in an earlier session.
	let hasCustomWidths = $state(Object.keys(initialPrefs.widths).length > 0);

	function resetColWidths() {
		colWidths = {};
		hasCustomWidths = false;
		persistPrefs();
	}

	/** The widest a column grows to fit its content — a long address shouldn't push the rest off the screen. */
	const MAX_FIT_WIDTH = 560;

	/** The current width of every column (header cells, in column order), for a first explicit layout. */
	function snapshotColWidths(): Record<string, number> {
		const snapshot: Record<string, number> = {};
		document.querySelectorAll(`[id="${tableId}"] thead th`).forEach((el, i) => {
			const c = columns[i];
			if (c) snapshot[c.key] = Math.round((el as HTMLElement).getBoundingClientRect().width);
		});
		return snapshot;
	}

	/** The room a cell's content wants, whatever its column currently allows: text clipped by an ellipsis still counts in full. */
	function contentWidth(cell: HTMLElement): number {
		const range = document.createRange();
		range.selectNodeContents(cell);
		const style = getComputedStyle(cell);
		const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
		return range.getBoundingClientRect().width + padding;
	}

	/**
	 * What a header cell needs: its label and the sort / filter icons beside it. The cell itself can't
	 * be measured as a whole — its menu button is as wide as the column is now, so every fit would
	 * read the current width back as the content and grow it again.
	 */
	function headerContentWidth(th: HTMLElement): number {
		const button = th.querySelector('button');
		if (!button || button.children.length === 0) return contentWidth(th);
		const style = getComputedStyle(th);
		const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
		const inner = getComputedStyle(button);
		const buttonPadding = (parseFloat(inner.paddingLeft) || 0) + (parseFloat(inner.paddingRight) || 0);
		const gap = parseFloat(inner.columnGap) || 0;
		let width = 0;
		for (const child of button.children) {
			// A truncated label still counts in full (its scrollWidth); an icon has only its box.
			width += child instanceof HTMLElement ? Math.max(child.scrollWidth, child.offsetWidth) : child.getBoundingClientRect().width;
		}
		return width + gap * Math.max(0, button.children.length - 1) + buttonPadding + padding;
	}

	/**
	 * Each column's width fitted to its content (just `onlyKey` when given): the widest of the header and
	 * the rows on this page, between the minimum and `MAX_FIT_WIDTH`, like double-clicking a column
	 * border in a spreadsheet. Hidden columns are left out.
	 */
	function measureFit(onlyKey?: string): Record<string, number> {
		const headerCells = [...document.querySelectorAll<HTMLElement>(`[id="${tableId}"] thead th`)];
		const bodyRows = [...document.querySelectorAll<HTMLElement>(`[id="${tableId}"] tbody tr:not([data-static])`)];
		const fit: Record<string, number> = {};
		headerCells.forEach((th, i) => {
			const col = columns[i];
			if (!col || hiddenCols.has(col.key) || (onlyKey && col.key !== onlyKey)) return;
			let widest = headerContentWidth(th);
			for (const row of bodyRows) {
				const cell = row.children[i] as HTMLElement | undefined;
				if (cell) widest = Math.max(widest, contentWidth(cell));
			}
			// A little air: the sort / filter arrow and the resize handle sit in the header's own padding.
			fit[col.key] = Math.min(MAX_FIT_WIDTH, Math.max(MIN_COL_WIDTH, Math.ceil(widest) + 8));
		});
		return fit;
	}

	/** Double-clicking a column's border: that column fits its content, and from then on the widths are the user's. */
	function autoFitColumn(key: string) {
		const base = Object.keys(colWidths).length > 0 ? { ...colWidths } : snapshotColWidths();
		colWidths = { ...base, ...measureFit(key) };
		hasCustomWidths = true;
		persistPrefs();
	}

	/** The toolbar's Auto Fit: back to widths that follow the content (with `autoFit`), or every column fitted once. */
	function autoFitAll() {
		// One button for both: once widths are customised (by hand or by this button) it puts them back.
		if (hasCustomWidths) {
			resetColWidths();
			return;
		}
		// Already following the content, nothing to fit.
		if (autoFit) return;
		colWidths = { ...snapshotColWidths(), ...measureFit() };
		hasCustomWidths = true;
		persistPrefs();
	}

	// `autoFit`: measured once the rows are on screen, and again when they change (another page, a filter)
	// or the shown columns do — unless the user has set widths of their own, which are left alone.
	$effect(() => {
		if (!autoFit || !browser) return;
		void rows;
		void hiddenCols;
		void columns;
		if (Object.keys(colWidths).length > 0) return;
		let cancelled = false;
		tick().then(async () => {
			await document.fonts?.ready;
			if (!cancelled && Object.keys(colWidths).length === 0) fitWidths = measureFit();
		});
		return () => (cancelled = true);
	});

	function onResizeMove(e: PointerEvent) {
		if (!resizingKey) return;
		const next = Math.max(MIN_COL_WIDTH, resizeStartWidth + (e.clientX - resizeStartX));
		colWidths = { ...colWidths, [resizingKey]: next };
	}

	function onResizeEnd() {
		window.removeEventListener('pointermove', onResizeMove);
		window.removeEventListener('pointerup', onResizeEnd);
		resizingKey = null;
		hasCustomWidths = Object.keys(colWidths).length > 0;
		persistPrefs();
	}

	function startResize(e: PointerEvent, col: DataTableColumn) {
		e.preventDefault();
		e.stopPropagation();
		if (Object.keys(colWidths).length === 0) {
			const headerCells = document.querySelectorAll(`[id="${tableId}"] thead th`);
			const snapshot: Record<string, number> = {};
			headerCells.forEach((el, i) => {
				const c = columns[i];
				if (c) snapshot[c.key] = Math.round((el as HTMLElement).getBoundingClientRect().width);
			});
			colWidths = snapshot;
		}
		resizingKey = col.key;
		resizeStartX = e.clientX;
		resizeStartWidth = colWidths[col.key] ?? 120;
		window.addEventListener('pointermove', onResizeMove);
		window.addEventListener('pointerup', onResizeEnd);
	}

	// The widths were captured on whatever screen the user resized on — on a much narrower screen
	// (e.g. saved on desktop, opened on mobile) table-layout:fixed would otherwise proportionally
	// squeeze every column to fit `w-full`, while the (nowrap) cell content doesn't shrink with it,
	// causing overlapping text. Giving the table an explicit width equal to the column-width sum
	// makes it overflow its container instead, so the existing horizontal scroll handles it.
	let tableTotalWidth = $derived.by(() => {
		const keys = Object.keys(effWidths);
		if (keys.length === 0) return undefined;
		// Hidden columns take no room — counting them left blank space at the table's right edge.
		return columns.reduce((sum, c) => sum + (hiddenCols.has(c.key) ? 0 : (effWidths[c.key] ?? 120)), 0);
	});

	// A column can still end up narrower than its content needs (a deliberate small drag, or a
	// width saved on a much wider screen than it's later viewed on). Without this, the page-authored
	// body cells (which use whitespace-nowrap) would overflow their fixed-width column and visually
	// bleed into the next one — this makes them truncate with an ellipsis instead, like a spreadsheet.
	let colWidthCellStyle = $derived(
		tableTotalWidth !== undefined
			? `<style>#${tableId} tbody td,#${tableId} tfoot td{overflow:hidden;text-overflow:ellipsis;}</style>`
			: ''
	);

	// --- Freeze columns -------------------------------------------------------
	// "Freeze Left" on a column pins it and every column to its left; "Freeze Right" pins it and
	// every column to its right (Excel/CodeOnTime-style) — via position:sticky on both the header
	// cells (which this component renders) and the body cells (page-authored — reached the same
	// nth-child way as the column chooser above). The two sides can't overlap: setting one that
	// would collide with the other clears the other.
	let frozenLeftKey = $state(initialPrefs.freezeLeft);
	let frozenRightKey = $state(initialPrefs.freezeRight);
	let colOffsetsLeft = $state<number[]>([]);
	let colOffsetsRight = $state<number[]>([]);

	function setFrozenLeft(key: string) {
		frozenLeftKey = frozenLeftKey === key ? '' : key;
		if (frozenLeftKey && frozenRightKey) {
			const li = columns.findIndex((c) => c.key === frozenLeftKey);
			const ri = columns.findIndex((c) => c.key === frozenRightKey);
			if (li >= ri) frozenRightKey = '';
		}
		persistPrefs();
	}

	function setFrozenRight(key: string) {
		frozenRightKey = frozenRightKey === key ? '' : key;
		if (frozenRightKey && frozenLeftKey) {
			const li = columns.findIndex((c) => c.key === frozenLeftKey);
			const ri = columns.findIndex((c) => c.key === frozenRightKey);
			if (li >= ri) frozenLeftKey = '';
		}
		persistPrefs();
	}

	let freezeChips = $derived.by(() => {
		const list: { side: 'left' | 'right'; label: string }[] = [];
		if (frozenLeftKey) {
			const col = columns.find((c) => c.key === frozenLeftKey);
			if (col) list.push({ side: 'left', label: col.label });
		}
		if (frozenRightKey) {
			const col = columns.find((c) => c.key === frozenRightKey);
			if (col) list.push({ side: 'right', label: col.label });
		}
		return list;
	});

	// --- Drag-to-scroll (desktop only) -----------------------------------
	// Click-drag anywhere that isn't itself interactive (a button, link, the resize handle, ...) to
	// pan the table horizontally, like a spreadsheet. A plain click (no real movement) still reaches
	// its normal target (row selection, sort, etc.) — only a genuine drag hijacks the click that
	// follows it, so panning never breaks the click-driven features already built on this table.
	const PAN_THRESHOLD = 5;
	let isPanning = false;
	let didPan = false;
	let panStartX = 0;
	let panStartScrollLeft = 0;
	let panningActive = $state(false);

	function isPanBlockedTarget(target: EventTarget | null): boolean {
		if (!(target instanceof Element)) return false;
		return !!target.closest(
			'button, a, input, select, textarea, [role="separator"], [role="menu"], [role="menuitem"], [contenteditable="true"]'
		);
	}

	function suppressNextClick(ev: MouseEvent) {
		ev.preventDefault();
		ev.stopPropagation();
		window.removeEventListener('click', suppressNextClick, true);
	}

	function onPanPointerDown(e: PointerEvent) {
		if (e.pointerType !== 'mouse' || e.button !== 0) return;
		if (isPanBlockedTarget(e.target)) return;
		const wrapper = document.getElementById(tableId);
		if (!wrapper || wrapper.scrollWidth <= wrapper.clientWidth) return;
		isPanning = true;
		didPan = false;
		panStartX = e.clientX;
		panStartScrollLeft = wrapper.scrollLeft;
		window.addEventListener('pointermove', onPanMove);
		window.addEventListener('pointerup', onPanUp);
	}

	function onPanMove(e: PointerEvent) {
		if (!isPanning) return;
		const wrapper = document.getElementById(tableId);
		if (!wrapper) return;
		const dx = e.clientX - panStartX;
		if (!didPan && Math.abs(dx) > PAN_THRESHOLD) {
			didPan = true;
			panningActive = true;
		}
		if (didPan) wrapper.scrollLeft = panStartScrollLeft - dx;
	}

	function onPanUp() {
		window.removeEventListener('pointermove', onPanMove);
		window.removeEventListener('pointerup', onPanUp);
		isPanning = false;
		panningActive = false;
		if (didPan) window.addEventListener('click', suppressNextClick, true);
	}

	// --- Move columns by dragging their header (desktop only) --------------------
	const COL_DRAG_THRESHOLD = 6;
	/** A header drag in progress: which column, and where it would land (before/after `target`). */
	let colDrag = $state<{ key: string; startX: number; active: boolean; target: string; after: boolean; x: number; px: number } | null>(null);

	function startColDrag(e: PointerEvent, col: DataTableColumn) {
		if (e.pointerType !== 'mouse' || e.button !== 0 || isFixedColumn(col)) return;
		// Not also a table pan: the wrapper's drag-to-scroll listens to pointerdown bubbling from here.
		e.stopPropagation();
		e.preventDefault();
		colDrag = { key: col.key, startX: e.clientX, active: false, target: '', after: false, x: 0, px: e.clientX };
		colScrollTimer = setInterval(autoScrollCols, 16);
		window.addEventListener('pointermove', onColDragMove);
		window.addEventListener('pointerup', onColDragEnd);
	}

	/** The header cell under `x` among the columns that can take it, and which side of its middle `x` is on. */
	function dropTarget(x: number): { key: string; after: boolean; edge: number } | null {
		const wrapper = document.getElementById(tableId);
		if (!wrapper) return null;
		const cells = [...wrapper.querySelectorAll<HTMLElement>('thead th')];
		const movable = columns.map((c, i) => ({ c, el: cells[i] })).filter(({ c, el }) => el && !hiddenCols.has(c.key));
		let hit: { key: string; after: boolean; edge: number } | null = null;
		for (const { c, el } of movable) {
			const r = el.getBoundingClientRect();
			if (x >= r.left && x <= r.right) {
				const after = x > r.left + r.width / 2;
				hit = { key: c.key, after, edge: after ? r.right : r.left };
			}
		}
		if (!hit) {
			// Past either end of the header: the nearest edge of the first or last cell.
			const first = movable[0]?.el.getBoundingClientRect();
			const last = movable[movable.length - 1]?.el.getBoundingClientRect();
			if (first && x < first.left) hit = { key: movable[0].c.key, after: false, edge: first.left };
			else if (last) hit = { key: movable[movable.length - 1].c.key, after: true, edge: last.right };
		}
		if (!hit) return null;
		// Nothing goes before the row checkbox or after the actions column.
		const targetCol = columns.find((c) => c.key === hit!.key);
		if (targetCol?.key === 'select' && !hit.after) return { ...hit, after: true };
		if (targetCol?.key === 'actions' && hit.after) return { ...hit, after: false };
		return hit;
	}

	let colScrollTimer: ReturnType<typeof setInterval> | undefined;

	/** Where the dragged column would land for the pointer at `colDrag.px`. */
	function updateColDropTarget() {
		if (!colDrag?.active) return;
		const hit = dropTarget(colDrag.px);
		colDrag.target = hit?.key ?? '';
		colDrag.after = hit?.after ?? false;
		colDrag.x = hit?.edge ?? 0;
	}

	function onColDragMove(e: PointerEvent) {
		if (!colDrag) return;
		colDrag.px = e.clientX;
		if (!colDrag.active && Math.abs(e.clientX - colDrag.startX) > COL_DRAG_THRESHOLD) colDrag.active = true;
		updateColDropTarget();
	}

	/** Near either edge of the table the drag scrolls it sideways, so a column can be carried to one that is off screen. */
	function autoScrollCols() {
		if (!colDrag?.active) return;
		const wrapper = document.getElementById(tableId);
		if (!wrapper) return;
		const r = wrapper.getBoundingClientRect();
		const EDGE = 56;
		const step = colDrag.px < r.left + EDGE ? -18 : colDrag.px > r.right - EDGE ? 18 : 0;
		if (step === 0) return;
		const before = wrapper.scrollLeft;
		wrapper.scrollLeft = before + step;
		if (wrapper.scrollLeft !== before) updateColDropTarget();
	}

	function onColDragEnd() {
		window.removeEventListener('pointermove', onColDragMove);
		window.removeEventListener('pointerup', onColDragEnd);
		clearInterval(colScrollTimer);
		const d = colDrag;
		colDrag = null;
		if (!d?.active) return;
		// The click that ends a drag must not open the column's menu.
		window.addEventListener('click', suppressNextClick, true);
		setTimeout(() => window.removeEventListener('click', suppressNextClick, true), 0);
		if (!d.target || d.target === d.key) return;
		const keys = columns.map((c) => c.key).filter((k) => k !== d.key);
		const at = keys.indexOf(d.target);
		if (at === -1) return;
		keys.splice(d.after ? at + 1 : at, 0, d.key);
		colOrder = keys.filter((k) => !columns.some((c) => c.key === k && (c.key === 'select' || c.key === 'actions')));
		persistPrefs();
	}

	/** The drop bar is fixed to the viewport at the header's height, so it needs no scroll maths. */
	let colDropBarStyle = $derived.by(() => {
		if (!colDrag?.active) return '';
		const head = document.getElementById(tableId)?.querySelector('thead');
		const r = head?.getBoundingClientRect();
		return r ? `left:${colDrag.x - 1}px;top:${r.top}px;height:${r.height}px` : '';
	});

	function resetColOrder() {
		colOrder = [];
		persistPrefs();
	}

	// The page draws its own body cells, in its own order, so they are moved to match `columns`. Each
	// cell remembers its place in the page's order (`data-ci`) the first time it is seen, which is
	// when Svelte has just made it. Rows with a different number of cells than columns (a group
	// header, the empty message) are left alone.
	function syncBodyOrder() {
		const wrapper = document.getElementById(tableId);
		if (!wrapper) return;
		const natural = columnsProp.map((c) => c.key);
		const want = columns.map((c) => natural.indexOf(c.key));
		for (const tr of wrapper.querySelectorAll<HTMLTableRowElement>('tbody > tr')) {
			const cells = [...tr.children].filter((el): el is HTMLElement => el.tagName === 'TD' || el.tagName === 'TH');
			if (cells.length !== natural.length) continue;
			const tagged = cells.filter((c) => c.dataset.ci !== undefined).length;
			if (tagged === 0) cells.forEach((c, i) => (c.dataset.ci = String(i)));
			else if (tagged !== cells.length) continue;
			const sorted = want.map((ci) => cells.find((c) => c.dataset.ci === String(ci))!);
			if (sorted.every((c, i) => c === cells[i])) continue;
			const ref = cells[cells.length - 1].nextSibling;
			for (const c of sorted) tr.insertBefore(c, ref);
		}
	}

	onMount(() => {
		// The saved order, applied once the page has hydrated (see `colOrder`).
		if (initialPrefs.order.length > 0) colOrder = initialPrefs.order;
		const wrapper = document.getElementById(tableId);
		const tbody = wrapper?.querySelector('tbody');
		if (!tbody) return;
		// A new page of rows, a filter, a sort: the fresh rows come in the page's order.
		const watch = new MutationObserver(() => syncBodyOrder());
		watch.observe(tbody, { childList: true });
		return () => watch.disconnect();
	});

	$effect(() => {
		void columns;
		void rows;
		if (!browser) return;
		void tick().then(syncBodyOrder);
	});

	function measureColumnOffsets() {
		if (typeof document === 'undefined') return;
		const headerCells = document.querySelectorAll(`[id="${tableId}"] thead th`);
		const widths: number[] = [];
		headerCells.forEach((el) => widths.push((el as HTMLElement).getBoundingClientRect().width));
		const left: number[] = [];
		let accLeft = 0;
		for (const w of widths) {
			left.push(accLeft);
			accLeft += w;
		}
		const right: number[] = new Array(widths.length).fill(0);
		let accRight = 0;
		for (let i = widths.length - 1; i >= 0; i--) {
			right[i] = accRight;
			accRight += widths[i];
		}
		colOffsetsLeft = left;
		colOffsetsRight = right;
	}

	// --- Row selection ----------------------------------------------------
	// A single click marks a row selected (click it again, or select another row, to change) —
	// purely a visual marker, no selection state is passed back to the page. The row itself gets
	// a plain in-flow highlight (data-state="selected", styled in app.css); on top of that we draw
	// a small accent bar that tracks the row's position but is NOT part of any table cell, so it can
	// stay pinned at the left edge of the scroll area regardless of horizontal scroll without the
	// column-overlap problem a sticky table cell would have (its neighbours in the row aren't sticky,
	// so nothing reserves space for it once scrolled — see the reverted attempt in app.css history).
	let selectedTr: HTMLTableRowElement | null = null;
	let markerVisible = $state(false);
	let markerTop = $state(0);
	let markerHeight = $state(0);
	let markerLeft = $state(0);

	function updateMarkerPosition() {
		if (!selectedTr || !selectedTr.isConnected) {
			markerVisible = false;
			return;
		}
		const wrapper = document.getElementById(tableId);
		if (!wrapper) {
			markerVisible = false;
			return;
		}
		const wrapperRect = wrapper.getBoundingClientRect();
		const trRect = selectedTr.getBoundingClientRect();
		markerTop = trRect.top - wrapperRect.top + wrapper.scrollTop;
		markerHeight = trRect.height;
		markerLeft = wrapper.scrollLeft;
		markerVisible = true;
	}

	// Freeze only makes sense once the table actually needs horizontal scrolling — offering it
	// otherwise (nothing to scroll past) would just be a confusing no-op menu item.
	let hasHorizontalOverflow = $state(false);

	// The rows area fills whatever height is left below the toolbar, so only it scrolls and the
	// pager stays in view. That's done in CSS (`data-fill-page` in app.css), not by measuring:
	// a measurement can only happen after the page is on screen, and the table visibly jumped
	// to its new height on every load.
	function refreshLayout() {
		measureColumnOffsets();
		updateMarkerPosition();
		const wrapper = document.getElementById(tableId);
		if (wrapper) hasHorizontalOverflow = wrapper.scrollWidth > wrapper.clientWidth + 1;
	}

	function handleBodyClick(e: MouseEvent) {
		const tr = (e.target as HTMLElement).closest('tr');
		if (!tr || tr.dataset.static === 'true') return;
		if (selectedTr === tr) {
			delete selectedTr.dataset.state;
			selectedTr = null;
			markerVisible = false;
			return;
		}
		if (selectedTr) delete selectedTr.dataset.state;
		(tr as HTMLTableRowElement).dataset.state = 'selected';
		selectedTr = tr as HTMLTableRowElement;
		updateMarkerPosition();
	}

	$effect(() => {
		// Column widths (and row positions) can shift for any of these reasons — re-measure after the next paint.
		void hiddenCols;
		void tableDensity.mode;
		void frozenLeftKey;
		void frozenRightKey;
		void effWidths;
		void rows;
		if (typeof window === 'undefined') return;
		requestAnimationFrame(refreshLayout);
	});

	$effect(() => {
		// Also re-measure on any layout-driven resize (viewport resize, sidebar collapse, zoom) —
		// the effect above only reacts to state changes, not layout changes.
		if (typeof window === 'undefined') return;
		const el = document.getElementById(tableId);
		if (!el) return;
		const observer = new ResizeObserver(() => requestAnimationFrame(refreshLayout));
		observer.observe(el);
		return () => observer.disconnect();
	});

	$effect(() => {
		// The two observers above only fire when the table's OWN box changes — a pure window-height
		// change (resize, orientation flip) needs its own listener to recompute how much room there
		// now is to fill.
		if (typeof window === 'undefined') return;
		const onResize = () => requestAnimationFrame(refreshLayout);
		window.addEventListener('resize', onResize);
		return () => window.removeEventListener('resize', onResize);
	});

	function frozenCellRules(i: number, inset: 'left' | 'right', value: number, edge: string): string {
		return (
			`#${tableId} thead th:nth-child(${i + 1}){position:sticky;${inset}:${value}px;z-index:6;background:var(--background);${edge}}` +
			`#${tableId} tbody td:nth-child(${i + 1}){position:sticky;${inset}:${value}px;z-index:2;background:var(--background);${edge}}` +
			`#${tableId} tfoot td:nth-child(${i + 1}){position:sticky;${inset}:${value}px;z-index:2;background:var(--background);${edge}}` +
			`#${tableId} tbody tr:nth-child(even) td:nth-child(${i + 1}){background:color-mix(in oklch, var(--muted) 40%, var(--background));}` +
			`#${tableId} tbody tr[data-state='selected'] td:nth-child(${i + 1}){background:var(--muted);}`
		);
	}

	/**
	 * Sticky offsets before the header has been measured — i.e. in the server render. Resized
	 * columns have known widths, so the offsets are exact; otherwise the left side can start at 0
	 * (nothing is scrolled yet, so sticky has no visible effect), but the right side can't: every
	 * right-frozen column at `right:0` would pile up on the same spot, so it waits for the measure.
	 */
	let offsetsFromWidths = $derived.by(() => {
		const visible = columns.map((c) => (hiddenCols.has(c.key) ? 0 : effWidths[c.key]));
		if (visible.some((w) => w === undefined)) return null;
		const widths = visible as number[];
		const left: number[] = [];
		let acc = 0;
		for (const w of widths) {
			left.push(acc);
			acc += w;
		}
		const right: number[] = new Array(widths.length).fill(0);
		acc = 0;
		for (let i = widths.length - 1; i >= 0; i--) {
			right[i] = acc;
			acc += widths[i];
		}
		return { left, right };
	});

	let frozenStyle = $derived.by(() => {
		const rules: string[] = [];
		const measured = colOffsetsLeft.length > 0;
		const offsetsLeft = measured ? colOffsetsLeft : (offsetsFromWidths?.left ?? []);
		const offsetsRight = measured ? colOffsetsRight : (offsetsFromWidths?.right ?? null);
		if (frozenLeftKey) {
			const boundary = columns.findIndex((c) => c.key === frozenLeftKey);
			for (let i = 0; boundary !== -1 && i <= boundary; i++) {
				if (hiddenCols.has(columns[i].key)) continue;
				const left = Math.round(offsetsLeft[i] ?? 0);
				const edge = i === boundary ? 'box-shadow:2px 0 6px -2px rgb(0 0 0 / .3);' : '';
				rules.push(frozenCellRules(i, 'left', left, edge));
			}
		}
		if (frozenRightKey && offsetsRight) {
			const boundary = columns.findIndex((c) => c.key === frozenRightKey);
			for (let i = boundary; boundary !== -1 && i < columns.length; i++) {
				if (hiddenCols.has(columns[i].key)) continue;
				const right = Math.round(offsetsRight[i] ?? 0);
				const edge = i === boundary ? 'box-shadow:-2px 0 6px -2px rgb(0 0 0 / .3);' : '';
				rules.push(frozenCellRules(i, 'right', right, edge));
			}
		}
		return rules.length ? `<style>${rules.join('')}</style>` : '';
	});

	$effect(() => {
		// A new page/sort/filter/group loaded a different set of row objects — the old DOM row (and
		// any selection on it) no longer corresponds to anything meaningful, so clear it.
		void rows;
		if (selectedTr) delete selectedTr.dataset.state;
		selectedTr = null;
		markerVisible = false;
	});

	$effect(() => {
		// Keep the marker glued to the row while horizontally scrolling (vertical scroll needs no
		// help — the marker is positioned inside the scrolling content, so it moves with it there).
		if (typeof window === 'undefined') return;
		const el = document.getElementById(tableId);
		if (!el) return;
		const onScroll = () => {
			if (markerVisible) markerLeft = el.scrollLeft;
		};
		el.addEventListener('scroll', onScroll, { passive: true });
		return () => el.removeEventListener('scroll', onScroll);
	});

	// --- Export (CSV / Excel / PDF) --------------------------------------
	let exporting = $state<'csv' | 'excel' | 'pdf' | null>(null);
	let exportTitle = $derived(
		loadExportRows ? 'Export semua data sesuai pencarian & filter' : 'Export data yang sedang ditampilkan'
	);

	function exportFilenameBase() {
		const slug = pageState.url.pathname.split('/').filter(Boolean).pop() ?? 'data';
		return `${slug}-${new Date().toISOString().slice(0, 10)}`;
	}

	async function buildExportData() {
		const exportable = columns.filter((c) => c.label);
		const header = exportable.map((c) => c.label);
		const source = loadExportRows ? await loadExportRows() : rows;
		const body = source.map((r) =>
			exportable.map((c) => {
				const raw = (r as Record<string, unknown>)[c.key];
				const formatted = c.format ? c.format(raw) : raw;
				return Array.isArray(formatted) ? formatted.join('; ') : (formatted ?? '');
			})
		);
		return { header, body };
	}

	function downloadBlob(blob: Blob, filename: string) {
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		document.body.appendChild(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
	}

	/** Runs one export, with the button busy meanwhile and a toast if fetching the rows fails. */
	async function runExport(kind: 'csv' | 'excel' | 'pdf', work: () => Promise<void>) {
		if (exporting) return;
		exporting = kind;
		try {
			await work();
		} catch {
			toast.error('Export gagal. Coba lagi.');
		} finally {
			exporting = null;
		}
	}

	function exportCsv() {
		return runExport('csv', async () => {
			const { header, body } = await buildExportData();
			const escape = (v: unknown) => {
				const s = String(v ?? '');
				return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
			};
			const csv = '﻿' + [header, ...body].map((row) => row.map(escape).join(',')).join('\r\n');
			downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${exportFilenameBase()}.csv`);
		});
	}

	function exportExcel() {
		return runExport('excel', async () => {
			const { header, body } = await buildExportData();
			const XLSX = await import('xlsx');
			const worksheet = XLSX.utils.aoa_to_sheet([header, ...body]);
			const workbook = XLSX.utils.book_new();
			XLSX.utils.book_append_sheet(workbook, worksheet, 'Data');
			XLSX.writeFile(workbook, `${exportFilenameBase()}.xlsx`);
		});
	}

	function exportPdf() {
		return runExport('pdf', async () => {
			const { header, body } = await buildExportData();
			const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
				import('jspdf'),
				import('jspdf-autotable')
			]);
			const doc = new JsPDF({ orientation: header.length > 5 ? 'landscape' : 'portrait' });
			autoTable(doc, {
				head: [header],
				body: body.map((row) => row.map((v) => String(v))),
				styles: { fontSize: 8 },
				headStyles: { fillColor: [30, 41, 59] }
			});
			doc.save(`${exportFilenameBase()}.pdf`);
		});
	}
</script>

<div class="flex flex-col gap-4" data-fill-page>
	<!--
		Actions sit together on the left in the order they're reached for — add, refresh, export,
		search — and view settings (columns, density) stay on the right. One wrapping row rather
		than two fixed groups, so on a phone the right group drops under the actions instead of
		the two being pushed to opposite ends of a wide screen. An open search box takes a row of
		its own there (order-last), so it never squeezes the buttons.
	-->
	<div class="flex flex-wrap items-center gap-2">
		{#if toolbarStart}
			{@render toolbarStart()}
		{/if}
		<Button
			type="button"
			variant="outline"
			size="icon"
			class="size-8"
			onclick={refreshData}
			disabled={isRefreshing}
			title="Muat ulang data"
		>
			<RefreshCw class={cn('size-3.5', isRefreshing && 'animate-spin')} />
		</Button>
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} type="button" variant="outline" size="sm" class="h-8" disabled={!!exporting} data-tip={exportTitle}>
						<Download class="size-3.5" />
						<span class="hidden sm:inline">Export</span>
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start">
				<DropdownMenu.Item onSelect={exportCsv}>
					<Download />
					CSV
				</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={exportExcel}>
					<FileSpreadsheet />
					Excel (.xlsx)
				</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={exportPdf}>
					<FileText />
					PDF
				</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
		{#if searchOpen}
			<div class="relative order-last w-full sm:order-none sm:w-64">
				<SearchIcon class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
				<Input
					bind:ref={searchInputEl}
					value={searchValue}
					oninput={(e) => handleSearchInput(e.currentTarget.value)}
					onblur={collapseSearchIfEmpty}
					onkeydown={handleSearchKeydown}
					placeholder={searchPlaceholder}
					class="h-8 pl-8 pr-8"
				/>
				{#if searchValue}
					<button
						type="button"
						class="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
						onclick={clearSearch}
						title="Hapus pencarian"
					>
						<X class="size-3.5" />
					</button>
				{/if}
			</div>
		{:else}
			<Button
				type="button"
				variant="outline"
				size="icon"
				class="size-8"
				onclick={openSearch}
				title="Cari (Ctrl+F)"
			>
				<SearchIcon class="size-3.5" />
			</Button>
		{/if}
		<div class="ml-auto flex flex-wrap items-center gap-2">
			{#if toolbar}
				{@render toolbar()}
			{/if}
			{#if groupableColumns.length > 0}
				<Select.Root type="single" value={groupByKey || '__none__'} onValueChange={(v) => setGroupBy(v === '__none__' ? '' : v)}>
					<Select.Trigger class="h-8 w-[160px] text-xs">
						{groupByKey ? `Group: ${columns.find((c) => c.key === groupByKey)?.label ?? ''}` : 'Tanpa grup'}
					</Select.Trigger>
					<Select.Content>
						<Select.Item value="__none__" label="Tanpa grup" />
						{#each groupableColumns as col (col.key)}
							<Select.Item value={col.key} label={col.label} />
						{/each}
					</Select.Content>
				</Select.Root>
			{/if}
			<ColumnChooser {columns} hidden={hiddenCols} onToggle={toggleColumn} />
			<Button
				type="button"
				variant="outline"
				size="icon"
				class="size-8"
				data-tip={hasCustomWidths
					? 'Lebar kolom disesuaikan — klik untuk mengembalikan ke default'
					: autoFit
						? 'Kolom mengikuti isinya'
						: 'Sesuaikan lebar semua kolom dengan isinya'}
				aria-label={hasCustomWidths ? 'Kembalikan lebar kolom default' : 'Sesuaikan lebar kolom dengan isinya'}
				onclick={autoFitAll}
			>
				{#if hasCustomWidths}
					<RotateCcw class="size-3.5" />
				{:else}
					<ArrowLeftRight class="size-3.5" />
				{/if}
			</Button>
			{#if colOrder.length > 0}
				<!-- Only while the columns were moved: one click puts them back, without a chip row of its own. -->
				<Button
					type="button"
					variant="outline"
					size="icon"
					class="size-8"
					title="Urutan kolom disesuaikan — klik untuk mengembalikan ke default"
					aria-label="Kembalikan urutan kolom default"
					onclick={resetColOrder}
				>
					<Undo2 class="size-3.5" />
				</Button>
			{/if}
			<!-- One button for both densities: it shows the one a click switches to, like Auto Fit / reset. -->
			<Button
				type="button"
				variant="outline"
				size="icon"
				class="size-8"
				data-tip={tableDensity.mode === 'compact' ? 'Baris lega' : 'Baris rapat'}
				aria-label={tableDensity.mode === 'compact' ? 'Baris lega' : 'Baris rapat'}
				onclick={() => setTableDensity(tableDensity.mode === 'compact' ? 'comfortable' : 'compact')}
			>
				{#if tableDensity.mode === 'compact'}
					<Rows3 class="size-3.5" />
				{:else}
					<Rows4 class="size-3.5" />
				{/if}
			</Button>
		</div>
	</div>

	{#if activeFilters.length > 0 || freezeChips.length > 0}
		<div class="flex flex-wrap items-center gap-1.5">
			{#each activeFilters as f (f.key)}
				<Badge variant="secondary" class="gap-1 py-1 pr-1 pl-2">
					<span class="text-muted-foreground">{f.label}:</span>
					{f.value}
					<button
						type="button"
						class="ml-0.5 rounded-full p-0.5 hover:bg-background/80"
						onclick={() => setFilter(f.key, '')}
						title="Hapus filter {f.label}"
					>
						<X class="size-3" />
					</button>
				</Badge>
			{/each}
			{#if activeFilters.length > 0}
				<Button type="button" variant="ghost" size="sm" class="h-6 px-2 text-xs text-muted-foreground" onclick={clearAllFilters}>
					Reset Filter
				</Button>
			{/if}
			{#each freezeChips as fc (fc.side)}
				<Badge variant="outline" class="gap-1 py-1 pr-1 pl-2">
					<Pin class="size-3 text-muted-foreground" />
					<span class="text-muted-foreground">Freeze {fc.side === 'left' ? 'Kiri' : 'Kanan'}:</span>
					{fc.label}
					<button
						type="button"
						class="ml-0.5 rounded-full p-0.5 hover:bg-background/80"
						onclick={() => (fc.side === 'left' ? setFrozenLeft(frozenLeftKey) : setFrozenRight(frozenRightKey))}
						title="Lepas freeze {fc.label}"
					>
						<X class="size-3" />
					</button>
				</Badge>
			{/each}
		</div>
	{/if}

	{#if groupByKey}
		<p class="text-xs text-muted-foreground">
			Mode grouping menampilkan seluruh data yang cocok filter ({total} baris), tanpa paginasi.
		</p>
	{/if}

	{@html columnStyle}
	{@html frozenStyle}
	{@html colWidthCellStyle}
	<div
		id={tableId}
		class={cn(
			'relative max-h-[70svh] overflow-y-auto rounded-lg border',
			resizingKey
				? 'cursor-col-resize [&_*]:select-none'
				: panningActive || colDrag?.active
					? 'cursor-grabbing select-none'
					: 'cursor-grab'
		)}
		data-fill-box
		data-slot="data-table"
		data-density={tableDensity.mode === 'compact' ? 'compact' : undefined}
		role="presentation"
		onpointerdown={onPanPointerDown}
	>
		{#if isLoading}
			<div class="absolute inset-0 z-10 flex items-center justify-center bg-background/60">
				<LoaderCircle class="size-5 animate-spin text-muted-foreground" />
			</div>
		{/if}
		{#if colDrag?.active && colDrag.target}
			<!-- Where the dragged column would land: a bar on the edge of the header cell it is over. -->
			<div class="pointer-events-none fixed z-[60] w-[3px] rounded bg-primary" style={colDropBarStyle}></div>
		{/if}
		{#if markerVisible}
			<div
				class="pointer-events-none absolute z-[4] w-[3px] bg-primary"
				style="top:{markerTop}px;height:{markerHeight}px;left:{markerLeft}px;"
			></div>
		{/if}
		<table
			class={cn('caption-bottom text-sm', tableTotalWidth !== undefined ? 'table-fixed' : 'w-full')}
			style={tableTotalWidth !== undefined ? `width:${tableTotalWidth}px` : ''}
		>
			{#if Object.keys(effWidths).length > 0}
				<!-- Hidden columns get no <col>: their cells are display:none, so the table has one
				     column fewer, and a <col> for them shifted every width after it by one. -->
				<colgroup>
					{#each columns.filter((c) => !hiddenCols.has(c.key)) as col (col.key)}
						<col style={effWidths[col.key] ? `width:${effWidths[col.key]}px` : ''} />
					{/each}
				</colgroup>
			{/if}
			<TableHeader>
				<TableRow class="hover:bg-transparent">
					{#each columns as col (col.key)}
						<TableHead
							class={cn(
								'group/th sticky top-0 z-[5] bg-background',
								colDrag?.active && colDrag.key === col.key && 'opacity-40',
								'text-center',
								col.class
							)}
						>
							{#if !isFixedColumn(col)}
								<!-- The handle that moves the column: a drag from the label would also open its filter menu. -->
								<div
									class="absolute top-0 left-0 z-[7] flex h-full w-3 cursor-grab touch-none items-center justify-center text-muted-foreground opacity-0 transition-opacity group-hover/th:opacity-100 hover:text-foreground"
									onpointerdown={(e) => startColDrag(e, col)}
									role="button"
									tabindex="-1"
									aria-label="Pindahkan kolom {col.label}"
									title="Tarik untuk memindahkan kolom"
								>
									<GripVertical class="size-3" />
								</div>
							{/if}
							{#if headerCells?.[col.key]}
								{@render headerCells[col.key]()}
							{:else if col.sortable || hasColumnFilter(col)}
								<ColumnHeaderMenu
									column={col}
									sortDir={sortDirOf(col.key)}
									filterToken={filterValue(col.key)}
									{rows}
									frozenLeft={frozenLeftKey === col.key}
									frozenRight={frozenRightKey === col.key}
									canFreeze={hasHorizontalOverflow}
									onSort={(dir) => setSort(col.key, dir)}
									loadOptions={loadColumnOptions ? (q) => loadColumnOptions(col.key, q) : undefined}
									onApply={(v) => setFilter(col.key, v)}
									onFreezeLeft={() => setFrozenLeft(col.key)}
									onFreezeRight={() => setFrozenRight(col.key)}
								/>
							{:else}
								<div class={'flex items-center justify-center'}>
									{col.label}
								</div>
							{/if}
							<div
								class="group absolute top-0 right-0 z-[7] flex h-full w-3 cursor-col-resize touch-none items-center justify-center sm:w-1.5"
								onpointerdown={(e) => startResize(e, col)}
								ondblclick={(e) => {
									e.stopPropagation();
									autoFitColumn(col.key);
								}}
								role="separator"
								aria-orientation="vertical"
								aria-label="Ubah lebar kolom {col.label}"
							>
								<div class="h-1/2 w-px bg-border group-hover:bg-primary group-active:bg-primary"></div>
							</div>
						</TableHead>
					{/each}
				</TableRow>
			</TableHeader>
			<TableBody onclick={handleBodyClick}>
				{#if rows.length === 0}
					<TableRow data-static="true">
						<td colspan={columns.length} class="p-8 text-center text-sm text-muted-foreground">
							{emptyMessage}
						</td>
					</TableRow>
				{:else if groupedRows}
					{#each groupedRows.groups as group (group.key)}
						{@const collapsed = collapsedGroups.has(group.key)}
						<TableRow data-static="true" class="cursor-pointer bg-muted/40 hover:bg-muted/60" onclick={() => toggleGroup(group.key)}>
							<td colspan={columns.length} class="p-2 px-3">
								<div class="flex flex-wrap items-center gap-2 text-sm">
									{#if collapsed}
										<ChevronRight class="size-3.5 shrink-0 text-muted-foreground" />
									{:else}
										<ChevronDown class="size-3.5 shrink-0 text-muted-foreground" />
									{/if}
									<span class="font-medium">{groupedRows.col.label}: {group.label}</span>
									<Badge variant="outline" class="font-normal">{group.items.length} baris</Badge>
									{#each columns.filter((c) => c.aggregate) as aggCol (aggCol.key)}
										<span
											class="text-xs text-muted-foreground"
											title={aggCol.aggregate === 'avg' ? 'Rata-rata' : aggCol.aggregate === 'count' ? 'Jumlah data' : 'Total'}
										>
											{aggCol.label}:
											<span class="font-medium text-foreground">{aggregateOf(aggCol, group.items)}</span>
										</span>
									{/each}
								</div>
							</td>
						</TableRow>
						{#if !collapsed}
							{#each group.items as item (item)}
								{@render row(item)}
							{/each}
						{/if}
					{/each}
				{:else}
					{#each rows as item (item)}
						{@render row(item)}
					{/each}
				{/if}
			</TableBody>
			{#if hasAggregate && rows.length > 0}
				<TableFooter>
					<TableRow class="hover:bg-transparent">
						{#each columns as col, i (col.key)}
							<TableCell
								class={cn(
									'sticky bottom-0 z-[5] border-t bg-muted',
									col.align === 'right' && 'text-right',
									col.align === 'center' && 'text-center'
								)}
							>
								{#if i === 0}
									Total
								{:else if col.aggregate}
									{totals && col.key in totals && col.aggregate === 'sum'
										? col.format
											? col.format(totals[col.key])
											: totals[col.key].toLocaleString('id-ID', { maximumFractionDigits: 1 })
										: aggregateOf(col, rows)}
								{/if}
							</TableCell>
						{/each}
					</TableRow>
				</TableFooter>
			{/if}
		</table>
	</div>

	{#if !paged}
		<p class="text-sm text-muted-foreground">
			{#if rows.length < total}
				Menampilkan <span class="font-medium text-foreground">{rows.length}</span> dari
			{/if}
			<span class="font-medium text-foreground">{total}</span> data
		</p>
	{:else if !groupByKey}
		<DataTablePagination
			{page}
			{pageSize}
			{total}
			{totalPages}
			{pageSizes}
			onPageChange={(p) => updateParams({ page: p })}
			onPageSizeChange={(ps) => updateParams({ pageSize: ps, page: 1 })}
		/>
	{/if}
</div>
