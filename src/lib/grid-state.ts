/**
 * Where a grid was left — search, filters, sort, page — kept for the rest of the browser tab's
 * session, so leaving for another menu and coming back finds it as it was instead of reset.
 *
 * In sessionStorage, not a cookie or localStorage: it lasts as long as the tab, and a filter
 * forgotten days ago can't quietly hide rows the next time the app is opened. Every access is
 * guarded — storage can be unavailable (private mode, blocked site data), and then grids simply
 * start fresh as before.
 *
 * Two kinds of grid:
 * - List pages (`DataTable`) keep their state in the URL. The page's query is remembered on every
 *   change, and a navigation to the bare path (menu, tab bar, a Kembali button) is pointed at it
 *   (`withRememberedQuery`, called from the app layout's `beforeNavigate`).
 * - Detail grids (`createDetailList`) keep it in memory; they save and read it here by endpoint.
 */

const PAGE_PREFIX = 'kelana-grid-query:';
const DETAIL_PREFIX = 'kelana-grid-detail:';

/** One-shot params that mean "do this once on arrival", not part of where the list was left. */
const TRANSIENT_PARAMS = ['focus'];

/** Remembers a list page's query; an empty one forgets it, so clearing everything sticks too. */
export function rememberPageQuery(url: URL): void {
	try {
		const params = new URLSearchParams(url.search);
		for (const key of TRANSIENT_PARAMS) params.delete(key);
		const query = params.toString();
		if (query) sessionStorage.setItem(PAGE_PREFIX + url.pathname, query);
		else sessionStorage.removeItem(PAGE_PREFIX + url.pathname);
	} catch {
		// storage unavailable — the page just starts fresh next time
	}
}

/**
 * The URL to go to instead of `url`, when it is a bare path whose list was left with a query in
 * this session; null otherwise. A URL that already carries a query is someone asking for exactly
 * that, so it is never changed.
 */
export function withRememberedQuery(url: URL): URL | null {
	if (url.search) return null;
	try {
		const query = sessionStorage.getItem(PAGE_PREFIX + url.pathname);
		if (!query) return null;
		const next = new URL(url);
		next.search = query;
		return next;
	} catch {
		return null;
	}
}

export interface DetailGridState {
	page: number;
	search: string;
	sortBy: string;
	sortDir: 'asc' | 'desc';
	filters: Record<string, string>;
	extra: Record<string, string>;
}

export function readDetailState(endpoint: string): Partial<DetailGridState> | null {
	try {
		const raw = sessionStorage.getItem(DETAIL_PREFIX + endpoint);
		const parsed = raw ? JSON.parse(raw) : null;
		return parsed && typeof parsed === 'object' ? parsed : null;
	} catch {
		return null;
	}
}

export function writeDetailState(endpoint: string, state: DetailGridState): void {
	try {
		sessionStorage.setItem(DETAIL_PREFIX + endpoint, JSON.stringify(state));
	} catch {
		// storage unavailable or full — not worth interrupting the grid over
	}
}
