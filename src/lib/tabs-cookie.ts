/**
 * The open-menu tab bar, kept in a cookie rather than localStorage so the server renders the
 * tabs the user actually has open.
 *
 * With localStorage the server could only ever render the pinned Dashboard tab; the rest were
 * added after hydration, so every refresh showed the bar empty for a moment and then filled it
 * in, nudging everything below. Same fix, and same reasoning, as `$lib/sidebar-prefs`.
 *
 * Shared by the server (reading the request's cookie) and the browser (writing it back).
 */
import type { OpenTab } from '$lib/tabs.svelte';

export const OPEN_TABS_COOKIE = 'kelana-open-tabs';
/** Where the tabs used to live. Read once to carry them over, then removed. */
export const LEGACY_TABS_KEY = 'kelana-open-tabs';

export interface OpenTabsState {
	tabs: OpenTab[];
	activeKey: string;
}

/** Browsers cap a cookie at about 4 KB; stay well inside it once URL-encoded. */
const MAX_COOKIE_CHARS = 3000;
const MAX_TABS = 30;

/** Compact on the wire: `[key, label, href, pinned?]` per tab. */
type Packed = { t: [string, string, string, 1?][]; a: string };

function pack(state: OpenTabsState, keepQuery: boolean): string {
	const packed: Packed = {
		t: state.tabs.slice(-MAX_TABS).map((tab) => {
			const href = keepQuery ? tab.href : tab.href.split('?')[0];
			return tab.pinned ? [tab.key, tab.label, href, 1] : [tab.key, tab.label, href];
		}),
		a: state.activeKey
	};
	return encodeURIComponent(JSON.stringify(packed));
}

/**
 * The cookie value for these tabs. A tab's href keeps the list's search and filters, which can
 * make it long; when the whole set won't fit, the query strings go first (the tab still opens
 * the right page), then the oldest unpinned tabs.
 */
export function serializeOpenTabs(state: OpenTabsState): string {
	let value = pack(state, true);
	if (value.length <= MAX_COOKIE_CHARS) return value;
	value = pack(state, false);
	const tabs = [...state.tabs];
	while (value.length > MAX_COOKIE_CHARS && tabs.some((t) => !t.pinned)) {
		tabs.splice(tabs.findIndex((t) => !t.pinned), 1);
		value = pack({ ...state, tabs }, false);
	}
	return value;
}

/** `null` when the cookie is missing or unreadable. Only same-site paths are accepted as hrefs. */
export function parseOpenTabs(raw: string | undefined | null): OpenTabsState | null {
	if (!raw) return null;
	try {
		// SvelteKit's cookies.get() has already decoded it once; a raw document.cookie hasn't.
		const text = raw.startsWith('%7B') ? decodeURIComponent(raw) : raw;
		const packed = JSON.parse(text) as Packed;
		if (!Array.isArray(packed?.t)) return null;
		const tabs: OpenTab[] = [];
		for (const entry of packed.t) {
			if (!Array.isArray(entry)) continue;
			const [key, label, href, pinned] = entry;
			if (typeof key !== 'string' || typeof label !== 'string' || typeof href !== 'string') continue;
			if (!href.startsWith('/') || href.startsWith('//')) continue;
			if (tabs.some((t) => t.key === key)) continue;
			tabs.push(pinned === 1 ? { key, label, href, pinned: true } : { key, label, href });
		}
		if (tabs.length === 0) return null;
		const activeKey = typeof packed.a === 'string' ? packed.a : tabs[0].key;
		return { tabs, activeKey };
	} catch {
		return null;
	}
}

/** The localStorage shape before the cookie: `{ tabs: OpenTab[], activeKey }`. */
export function parseLegacyTabs(raw: string | null): OpenTabsState | null {
	if (!raw) return null;
	try {
		const old = JSON.parse(raw) as { tabs?: OpenTab[]; activeKey?: string };
		if (!Array.isArray(old?.tabs)) return null;
		const packed: Packed = {
			t: old.tabs.map((t) => (t?.pinned ? [t.key, t.label, t.href, 1] : [t?.key, t?.label, t?.href]) as Packed['t'][number]),
			a: old.activeKey ?? ''
		};
		// Run it through the same validation as the cookie.
		return parseOpenTabs(JSON.stringify(packed));
	} catch {
		return null;
	}
}

/** Client-side only. */
export function writeOpenTabsCookie(state: OpenTabsState) {
	if (typeof document === 'undefined') return;
	document.cookie = `${OPEN_TABS_COOKIE}=${serializeOpenTabs(state)}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
