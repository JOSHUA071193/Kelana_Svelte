/**
 * Open-menu tabs, shared app-wide (like `theme.svelte.ts`/`table-density.svelte.ts`) — a browser
 * tab-like bar: navigating to a menu opens (or, if already open, just focuses) a tab for it, so the
 * same menu never appears twice. Icons aren't stored here — they're resolved at render time from
 * the live menu config by `key`, since a Svelte component reference can't survive JSON.stringify.
 */
import { writeOpenTabsCookie, type OpenTabsState } from '$lib/tabs-cookie';

export interface OpenTab {
	key: string;
	label: string;
	href: string;
	pinned?: boolean;
}

const DASHBOARD_TAB: OpenTab = { key: 'dashboard', label: 'Dashboard', href: '/dashboard', pinned: true };

export const tabState = $state<{ tabs: OpenTab[]; activeKey: string }>({
	tabs: [DASHBOARD_TAB],
	activeKey: 'dashboard'
});

export interface TabTarget {
	key: string;
	label: string;
}

function applyActive(target: TabTarget | null, currentPath: string) {
	if (!target) {
		tabState.activeKey = '';
		return;
	}
	const existing = tabState.tabs.find((t) => t.key === target.key);
	if (existing) existing.href = currentPath;
	else tabState.tabs.push({ key: target.key, label: target.label, href: currentPath });
	tabState.activeKey = target.key;
}

/**
 * Sets the bar up from the cookie the request carried (`$lib/tabs-cookie`), with the page being
 * rendered already opened and active — so the server's HTML holds the finished bar and hydration
 * changes nothing. Called synchronously from the (app) layout, on the server and in the browser.
 *
 * On the server this writes module-level state, which is shared between requests. That's safe
 * only because it is overwritten here, first, by every render that shows the bar, and a Svelte
 * server render is synchronous — no other request's render can run in between.
 */
export function seedTabs(saved: OpenTabsState | null, target: TabTarget | null, currentPath: string) {
	tabState.tabs = saved?.tabs.length ? saved.tabs.map((t) => ({ ...t })) : [DASHBOARD_TAB];
	tabState.activeKey = saved?.activeKey ?? DASHBOARD_TAB.key;
	applyActive(target, currentPath);
}

function persist() {
	writeOpenTabsCookie({ tabs: tabState.tabs, activeKey: tabState.activeKey });
}

/** Reactively called (from the root layout) whenever the URL changes. Ensures the menu the current
 * path belongs to has an open tab — reusing it, never duplicating, if already open — and marks it
 * active. `target: null` (current path isn't a known menu, e.g. /chat or /profile) just clears which
 * tab is shown active, leaving the open tab list untouched. */
export function syncActiveTab(target: TabTarget | null, currentPath: string) {
	applyActive(target, currentPath);
	if (target) persist();
}

/** User clicked a tab in the bar — returns the href to navigate to. */
export function activateTab(key: string): string | undefined {
	const tab = tabState.tabs.find((t) => t.key === key);
	if (!tab) return undefined;
	tabState.activeKey = key;
	persist();
	return tab.href;
}

/** Closes a tab. Returns the href to navigate to if the closed tab was the active one — always some
 * tab remains open (Dashboard is pinned back in if the list would otherwise go empty). */
export function closeTab(key: string): string | undefined {
	const idx = tabState.tabs.findIndex((t) => t.key === key);
	if (idx === -1) return undefined;
	const wasActive = tabState.activeKey === key;
	tabState.tabs.splice(idx, 1);
	if (tabState.tabs.length === 0) tabState.tabs.push(DASHBOARD_TAB);
	persist();
	if (!wasActive) return undefined;
	const neighbor = tabState.tabs[idx] ?? tabState.tabs[idx - 1] ?? tabState.tabs[0];
	tabState.activeKey = neighbor.key;
	persist();
	return neighbor.href;
}

/** Reorders an open tab by drag — moves the tab at `key` so it sits at `toIndex` among the full
 * tab list. Pinned tabs (Dashboard) can't be dragged and always stay put at the front; a drop
 * target before the last pinned tab is clamped to right after it. No-op if nothing actually moves. */
export function moveTab(key: string, toIndex: number) {
	const tabs = tabState.tabs;
	const fromIndex = tabs.findIndex((t) => t.key === key);
	if (fromIndex === -1) return;
	const tab = tabs[fromIndex];
	if (tab.pinned) return;
	const minIndex = tabs.findIndex((t) => !t.pinned);
	const clamped = Math.max(minIndex, Math.min(toIndex, tabs.length - 1));
	if (clamped === fromIndex) return;
	const next = [...tabs];
	next.splice(fromIndex, 1);
	next.splice(clamped, 0, tab);
	tabState.tabs = next;
	persist();
}

/** Closes every tab except pinned ones (Dashboard). Returns the href to navigate to if the active
 * tab was among those closed (i.e. we need to leave the page we're on). */
export function closeAllTabs(): string | undefined {
	const wasActiveClosed = !tabState.tabs.find((t) => t.key === tabState.activeKey)?.pinned;
	tabState.tabs = tabState.tabs.filter((t) => t.pinned);
	if (tabState.tabs.length === 0) tabState.tabs.push(DASHBOARD_TAB);
	if (!wasActiveClosed) {
		persist();
		return undefined;
	}
	tabState.activeKey = tabState.tabs[0].key;
	persist();
	return tabState.tabs[0].href;
}
