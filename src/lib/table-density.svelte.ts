/**
 * Row density for every grid, app-wide. Kept in a cookie so the server renders rows at the
 * chosen height — with localStorage a "rapat" choice applied only after hydration, and every
 * table jumped on refresh. See `$lib/sidebar-prefs` for the same fix.
 */
export const TABLE_DENSITY_COOKIE = 'kelana-table-density';
const LEGACY_KEY = 'kelana-table-density';

export type TableDensity = 'comfortable' | 'compact';

/** Shared across every DataTable instance app-wide, like the theme picker — a display preference, not per-page state. */
export const tableDensity = $state<{ mode: TableDensity }>({ mode: 'comfortable' });

export function parseTableDensity(raw: string | undefined | null): TableDensity | null {
	return raw === 'compact' || raw === 'comfortable' ? raw : null;
}

/**
 * Sets the mode from the request's cookie before anything renders — called synchronously by the
 * (app) layout on the server and in the browser. Module state on the server is shared between
 * requests, which is fine here for the reason given on `seedTabs`.
 */
export function seedTableDensity(mode: TableDensity | null) {
	tableDensity.mode = mode ?? 'comfortable';
	seeded = mode !== null;
}

let seeded = false;
let migrated = false;

/** One-time carry-over from localStorage, for a browser that chose a density before the cookie. */
export function initTableDensity() {
	if (migrated || seeded || typeof window === 'undefined') return;
	migrated = true;
	try {
		const legacy = parseTableDensity(localStorage.getItem(LEGACY_KEY));
		if (legacy) setTableDensity(legacy);
		localStorage.removeItem(LEGACY_KEY);
	} catch {
		// storage unavailable — nothing to carry over
	}
}

export function setTableDensity(mode: TableDensity) {
	tableDensity.mode = mode;
	seeded = true;
	if (typeof document !== 'undefined') {
		document.cookie = `${TABLE_DENSITY_COOKIE}=${mode}; Path=/; Max-Age=31536000; SameSite=Lax`;
	}
}
