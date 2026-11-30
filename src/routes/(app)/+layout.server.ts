import type { LayoutServerLoad } from './$types';
import { parseSidebarPrefs } from '$lib/sidebar-prefs';
import { OPEN_TABS_COOKIE, parseOpenTabs } from '$lib/tabs-cookie';
import { gridCookieName, parseGridPrefs } from '$lib/grid-prefs';
import { TABLE_DENSITY_COOKIE, parseTableDensity } from '$lib/table-density.svelte';
import { getVisibleMenuKeysForUser } from '$lib/server/permissions';
import { getCatalog } from '$lib/server/repositories/menu';
import { getOnlineUsers, getRecentMessages, getUnreadSummary } from '$lib/server/chat-hub';

export const load: LayoutServerLoad = async ({ locals, cookies, url, untrack }) => {
	const user = locals.user!;
	// Untracked: reading the path would otherwise re-run this whole load (catalog, chat) on
	// every navigation. Only the server render needs it — in the browser the grid reads its
	// cookie directly — so a stale value after a client-side navigation is never used.
	const path = untrack(() => url.pathname);

	// The catalog is process-cached, so this is normally not a database round trip.
	const [visibleMenu, catalog, messages, unread] = await Promise.all([
		getVisibleMenuKeysForUser(user),
		getCatalog(),
		getRecentMessages(),
		getUnreadSummary(user.id)
	]);

	return {
		user,
		visibleMenu,
		// Already read in hooks.server.ts, which needed it before the HTML went out — passed
		// along rather than queried a second time. Null on client-side navigations, where the
		// theme is long since applied and the client ignores it.
		themePrefs: locals.themePrefs,
		sidebar: parseSidebarPrefs((name) => cookies.get(name)),
		// Both read from cookies so the server renders the tab bar and row heights the user
		// actually has — see $lib/tabs-cookie and $lib/table-density.svelte.
		openTabs: parseOpenTabs(cookies.get(OPEN_TABS_COOKIE)),
		tableDensity: parseTableDensity(cookies.get(TABLE_DENSITY_COOKIE)),
		// The column layout of the grid on this page, if it has one — see $lib/grid-prefs.
		gridPrefs: {
			path,
			prefs: parseGridPrefs(cookies.get(gridCookieName(path))),
			// A page with a second grid keeps that grid's layout in its own cookie, `<page cookie>_<scope>`.
			scoped: Object.fromEntries(
				cookies
					.getAll()
					.filter((c) => c.name.startsWith(`${gridCookieName(path)}_`))
					.map((c) => [c.name.slice(gridCookieName(path).length + 1), parseGridPrefs(c.value)])
			)
		},
		modules: catalog.modules.filter((m) => m.status === 'active'),
		menuItems: catalog.menuItems.filter((m) => m.status === 'active'),
		chatInit: {
			messages,
			onlineUsers: getOnlineUsers(),
			unread
		}
	};
};
