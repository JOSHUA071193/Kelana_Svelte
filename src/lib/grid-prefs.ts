/**
 * A grid's column layout — hidden columns, dragged widths, frozen columns — in one cookie per
 * page, so the server renders the table the way the user left it.
 *
 * These used to be localStorage keys, applied after hydration: a hidden column showed and then
 * vanished, resized columns snapped to their widths, on every refresh. Same fix as
 * `$lib/tabs-cookie` and `$lib/sidebar-prefs`.
 *
 * One cookie per page rather than one for all: the cookie is scoped to its page's path, so it
 * only travels with requests for that page, and no single cookie grows toward the ~4 KB limit
 * as more grids get customised. Per browser, like the rest of the view preferences.
 */

export interface GridPrefs {
	hidden: string[];
	widths: Record<string, number>;
	freezeLeft: string;
	freezeRight: string;
	/** Column keys in the order the user dragged them into; empty = the page's own order. */
	order: string[];
}

export const EMPTY_GRID_PREFS: GridPrefs = { hidden: [], widths: {}, freezeLeft: '', freezeRight: '', order: [] };

/**
 * A readable, cookie-safe name per page: `/master/supplier` → `kelana-grid-master-supplier`.
 *
 * A page with a second grid gives it a `scope` (`out`), which is joined with `_` —
 * `kelana-grid-finance-kas-bank_out` — so its layout is kept apart from the first grid's. `_` can't
 * come out of the page part (it only has letters, digits and `-`), so one page's scoped names
 * can never be mistaken for another page's.
 */
export function gridCookieName(pathname: string, scope = ''): string {
	const page = 'kelana-grid' + (pathname.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '') || '-root');
	const suffix = scope.toLowerCase().replace(/[^a-z0-9]+/g, '');
	return suffix ? `${page}_${suffix}` : page;
}

/** The scope of a grid with URL-param prefix `out_` is `out`; the first grid (no prefix) has none. */
export function gridScope(paramPrefix: string): string {
	return paramPrefix.replace(/[^a-zA-Z0-9]+/g, '');
}

/** Compact on the wire. */
type Packed = { h?: string[]; w?: Record<string, number>; l?: string; r?: string; o?: string[] };

export function parseGridPrefs(raw: string | undefined | null): GridPrefs | null {
	if (!raw) return null;
	try {
		// SvelteKit's cookies.get() has already decoded it; document.cookie hasn't.
		const text = raw.startsWith('%7B') ? decodeURIComponent(raw) : raw;
		const p = JSON.parse(text) as Packed;
		if (!p || typeof p !== 'object') return null;
		const widths: Record<string, number> = {};
		for (const [key, value] of Object.entries(p.w ?? {})) {
			const n = Math.round(Number(value));
			if (Number.isFinite(n) && n > 0 && n < 5000) widths[key] = n;
		}
		return {
			hidden: Array.isArray(p.h) ? p.h.filter((k) => typeof k === 'string') : [],
			widths,
			freezeLeft: typeof p.l === 'string' ? p.l : '',
			freezeRight: typeof p.r === 'string' ? p.r : '',
			order: Array.isArray(p.o) ? p.o.filter((k) => typeof k === 'string') : []
		};
	} catch {
		return null;
	}
}

function isEmpty(prefs: GridPrefs): boolean {
	return (
		prefs.hidden.length === 0 &&
		Object.keys(prefs.widths).length === 0 &&
		!prefs.freezeLeft &&
		!prefs.freezeRight &&
		prefs.order.length === 0
	);
}

/** Browser only. */
export function readGridPrefsCookie(pathname: string, scope = ''): GridPrefs | null {
	if (typeof document === 'undefined') return null;
	const prefix = `${gridCookieName(pathname, scope)}=`;
	const entry = document.cookie.split('; ').find((c) => c.startsWith(prefix));
	return entry ? parseGridPrefs(entry.slice(prefix.length)) : null;
}

/** Browser only. An all-default layout deletes the cookie rather than storing an empty one. */
export function writeGridPrefsCookie(pathname: string, prefs: GridPrefs, scope = '') {
	if (typeof document === 'undefined') return;
	const base = `${gridCookieName(pathname, scope)}=`;
	const attrs = `; Path=${pathname}; SameSite=Lax`;
	if (isEmpty(prefs)) {
		document.cookie = `${base}${attrs}; Max-Age=0`;
		return;
	}
	const packed: Packed = {};
	if (prefs.hidden.length) packed.h = prefs.hidden;
	if (Object.keys(prefs.widths).length) packed.w = prefs.widths;
	if (prefs.freezeLeft) packed.l = prefs.freezeLeft;
	if (prefs.freezeRight) packed.r = prefs.freezeRight;
	if (prefs.order.length) packed.o = prefs.order;
	document.cookie = `${base}${encodeURIComponent(JSON.stringify(packed))}${attrs}; Max-Age=31536000`;
}

/**
 * The localStorage keys these lived under, for a one-time carry-over. Returns null when there's
 * nothing to carry; either way the old keys are removed.
 */
export function takeLegacyGridPrefs(pathname: string): GridPrefs | null {
	if (typeof localStorage === 'undefined') return null;
	const keys = {
		hidden: `kelana-table-cols:${pathname}`,
		widths: `kelana-table-colwidths:${pathname}`,
		left: `kelana-table-freeze-left:${pathname}`,
		right: `kelana-table-freeze-right:${pathname}`
	};
	try {
		const hiddenRaw = localStorage.getItem(keys.hidden);
		const widthsRaw = localStorage.getItem(keys.widths);
		const left = localStorage.getItem(keys.left);
		const right = localStorage.getItem(keys.right);
		for (const key of Object.values(keys)) localStorage.removeItem(key);
		if (hiddenRaw === null && widthsRaw === null && left === null && right === null) return null;
		const packed: Packed = {
			h: hiddenRaw ? JSON.parse(hiddenRaw) : [],
			w: widthsRaw ? JSON.parse(widthsRaw) : {},
			l: left ?? '',
			r: right ?? ''
		};
		return parseGridPrefs(JSON.stringify(packed));
	} catch {
		return null;
	}
}
