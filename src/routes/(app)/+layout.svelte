<script lang="ts">
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import {
		LEGACY_COLLAPSED_KEY,
		SIDEBAR_COLLAPSED_COOKIE,
		writeSidebarCookie
	} from '$lib/sidebar-prefs';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { withRememberedQuery } from '$lib/grid-state';
	import { buildAdminMenuGroup, buildVisibleMenu, findMenuMatch } from '$lib/config/menu';
	import AppSidebar from '$lib/components/layout/app-sidebar.svelte';
	import TabBar from '$lib/components/layout/tab-bar.svelte';
	import { Toaster } from '$lib/components/ui/sonner';
	import { initChatClient } from '$lib/chat-client.svelte';
	import { hydrateFromServer } from '$lib/theme.svelte';
	import { seedTabs, syncActiveTab, tabState, type TabTarget } from '$lib/tabs.svelte';
	import { LEGACY_TABS_KEY, parseLegacyTabs, writeOpenTabsCookie } from '$lib/tabs-cookie';
	import { seedTableDensity } from '$lib/table-density.svelte';
	import { zenModeState, exitZenMode } from '$lib/zen-mode.svelte';
	import { Button } from '$lib/components/ui/button';
	import Minimize2 from '@lucide/svelte/icons/minimize-2';

	let { data, children } = $props();

	let menu = $derived([
		...buildVisibleMenu(data.modules, data.menuItems, data.visibleMenu.menuKeys),
		...(data.user.isAdmin ? [buildAdminMenuGroup()] : [])
	]);

	$effect(() => {
		initChatClient({
			userId: data.user.id,
			initialMessages: data.chatInit.messages,
			initialOnlineUsers: data.chatInit.onlineUsers,
			initialUnreadRoom: data.chatInit.unread.room,
			initialUnreadDm: data.chatInit.unread.dm
		});
	});

	function tabTarget(path: string): TabTarget | null {
		if (path === '/dashboard') return { key: 'dashboard', label: 'Dashboard' };
		const match = findMenuMatch(menu, path);
		return match ? { key: match.key, label: match.label } : null;
	}

	// Synchronous, not in an effect: the server has to render the finished tab bar and row
	// height, or the page visibly changes once the browser takes over.
	untrack(() => {
		seedTabs(data.openTabs, tabTarget(page.url.pathname), page.url.pathname);
		seedTableDensity(data.tableDensity);
	});

	// One-time carry-over from localStorage, where the tabs lived before the cookie.
	$effect(() => {
		if (untrack(() => data.openTabs) !== null) return;
		try {
			const legacy = parseLegacyTabs(localStorage.getItem(LEGACY_TABS_KEY));
			localStorage.removeItem(LEGACY_TABS_KEY);
			if (!legacy) return;
			seedTabs(legacy, tabTarget(page.url.pathname), page.url.pathname);
			writeOpenTabsCookie({ tabs: tabState.tabs, activeKey: tabState.activeKey });
		} catch {
			// storage unavailable or unreadable — start from the default bar
		}
	});

	// Runs after `initTheme()` in the root layout has read localStorage, and only takes over
	// when the account actually has preferences saved — see `hydrateFromServer`.
	$effect(() => {
		hydrateFromServer(data.themePrefs);
	});

	afterNavigate(() => {
		syncActiveTab(tabTarget(page.url.pathname), page.url.pathname);
	});

	// A list opened by its bare path — menu, tab bar, a Kembali button — goes back to the search,
	// filters, sort and page it was left with this session (`$lib/grid-state`). Back/forward keep
	// the URL they return to, so only link clicks and goto are redirected. A goto to the page it is
	// already on is that page clearing its own query (closing a `?bayar=` / `?kw=` popup, the last
	// filter): sending it back would reopen what was just closed.
	beforeNavigate((nav) => {
		if ((nav.type !== 'link' && nav.type !== 'goto') || !nav.to?.route.id) return;
		if (nav.type === 'goto' && nav.from?.url.pathname === nav.to.url.pathname) return;
		const remembered = withRememberedQuery(nav.to.url);
		if (!remembered) return;
		nav.cancel();
		// After the cancelled navigation has finished unwinding, not from inside it.
		queueMicrotask(() => void goto(remembered));
	});

	// Seeded from the cookie the server already rendered with, so hydration changes nothing.
	let sidebarCollapsed = $state(untrack(() => data.sidebar.collapsed ?? false));

	// One-time carry-over from localStorage, where this lived before it moved to a cookie.
	$effect(() => {
		if (untrack(() => data.sidebar.collapsed) !== null) return;
		try {
			const legacy = localStorage.getItem(LEGACY_COLLAPSED_KEY);
			if (legacy === null) return;
			sidebarCollapsed = legacy === 'true';
			writeSidebarCookie(SIDEBAR_COLLAPSED_COOKIE, sidebarCollapsed ? '1' : '0');
			localStorage.removeItem(LEGACY_COLLAPSED_KEY);
		} catch {
			// storage unavailable — nothing to carry over
		}
	});

	function toggleSidebar() {
		sidebarCollapsed = !sidebarCollapsed;
		writeSidebarCookie(SIDEBAR_COLLAPSED_COOKIE, sidebarCollapsed ? '1' : '0');
	}
</script>

<div class="flex h-svh w-full overflow-hidden">
	{#if !zenModeState.active}
		<AppSidebar {menu} collapsed={sidebarCollapsed} initialWidth={data.sidebar.width} onToggle={toggleSidebar} />
	{/if}
	<div class="flex min-w-0 flex-1 flex-col overflow-hidden">
		{#if !zenModeState.active}
			<TabBar {menu} user={data.user} />
		{/if}
		<main class="relative flex-1 min-w-0 overflow-y-auto p-4 md:p-6">
			{#if zenModeState.active}
				<Button
					variant="secondary"
					size="icon"
					onclick={exitZenMode}
					class="fixed top-3 right-3 z-40 shadow-md"
					title="Keluar dari tampilan maksimal"
				>
					<Minimize2 class="size-4" />
				</Button>
			{/if}
			{@render children()}
		</main>
	</div>
</div>

<Toaster richColors position="top-right" />
