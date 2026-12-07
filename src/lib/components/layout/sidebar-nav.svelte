<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import type { ModuleGroup, MenuGroupLevel } from '$lib/types';
	import { MENU_GROUP_LABEL, MENU_GROUP_ORDER } from '$lib/types';
	import { MENU_GROUP_ICON } from '$lib/config/menu';
	import { cn } from '$lib/utils';
	import { Input } from '$lib/components/ui/input';
	import SearchIcon from '@lucide/svelte/icons/search';
	import XIcon from '@lucide/svelte/icons/x';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';

	let {
		menu,
		collapsed = false,
		onNavigate
	}: { menu: ModuleGroup[]; collapsed?: boolean; onNavigate?: () => void } = $props();

	let search = $state('');
	let collapsedModules = $state(new Set<string>());
	let collapsedGroups = $state(new Set<string>());
	/**
	 * Parent menus (Sales Order › Generate / Monitoring) start folded so long modules stay short;
	 * the one holding the open page starts unfolded. A click flips that default.
	 */
	let flippedParents = $state(new Set<string>());

	function isActive(path: string) {
		const current = page.url.pathname;
		return current === path || current.startsWith(path + '/');
	}

	function toggleModule(key: string) {
		const next = new Set(collapsedModules);
		next.has(key) ? next.delete(key) : next.add(key);
		collapsedModules = next;
	}

	function toggleParent(key: string) {
		const next = new Set(flippedParents);
		next.has(key) ? next.delete(key) : next.add(key);
		flippedParents = next;
	}

	function toggleGroup(key: string) {
		const next = new Set(collapsedGroups);
		next.has(key) ? next.delete(key) : next.add(key);
		collapsedGroups = next;
	}

	let filteredMenu = $derived.by(() => {
		const query = search.trim().toLowerCase();
		if (!query) return menu;

		return menu
			.map((group) => ({
				...group,
				menus: group.menus.filter(
					(menuItem) =>
						menuItem.label.toLowerCase().includes(query) || group.label.toLowerCase().includes(query)
				)
			}))
			.filter((group) => group.menus.length > 0);
	});

	let isSearching = $derived(search.trim().length > 0);

	/**
	 * Dashboard isn't a Sub Modul (every user may open it — hooks.server.ts lets /dashboard through
	 * without a permission check), so it is a fixed link above the catalog rather than a menu row.
	 */
	const showDashboard = $derived(!isSearching || 'dashboard'.includes(search.trim().toLowerCase()));
	const dashboardActive = $derived(page.url.pathname === '/dashboard');

	/** Menu items for a module split into { 0: [...ungrouped], 1: [...Master], 2: [...Transaksi], 3: [...Report] }. */
	function groupByLevel(group: ModuleGroup) {
		const byLevel = new Map<MenuGroupLevel, typeof group.menus>();
		for (const item of group.menus) {
			const list = byLevel.get(item.level) ?? [];
			list.push(item);
			byLevel.set(item.level, list);
		}
		return byLevel;
	}

	type MenuList = ModuleGroup['menus'];

	/**
	 * A menu whose path continues another menu's path in the same list (`/sales/so/generate`
	 * under `/sales/so`) is shown as that menu's child, like the nested nodes of the old
	 * Web.Sitemap. A parent with children is a toggle, not a link (its own page is empty in COT).
	 */
	function nest(items: MenuList) {
		const parentOf = (item: MenuList[number]) =>
			items
				.filter((p) => p !== item && p.path && item.path.startsWith(p.path + '/'))
				.sort((a, b) => b.path.length - a.path.length)[0];
		return items
			.filter((item) => !parentOf(item))
			.map((item) => ({ item, children: items.filter((c) => c !== item && c.path.startsWith(item.path + '/')) }));
	}

	function handleNavigate() {
		search = '';
		onNavigate?.();
	}

	// --- Collapsed (icon-rail) flyout: hovering/focusing a module icon peeks its full menu ---
	let flyoutModuleKey = $state<string | null>(null);
	let flyoutPos = $state({ top: 0, left: 0 });
	/** The hovered icon's top; the flyout starts there but moves up to stay on screen. */
	let flyoutAnchor = 0;
	let flyoutEl = $state<HTMLElement | null>(null);
	let closeTimer: ReturnType<typeof setTimeout> | undefined;

	function openFlyout(key: string, target: HTMLElement) {
		clearTimeout(closeTimer);
		const rect = target.getBoundingClientRect();
		flyoutAnchor = rect.top;
		flyoutPos = { top: rect.top, left: rect.right + 8 };
		flyoutModuleKey = key;
	}

	function scheduleCloseFlyout() {
		clearTimeout(closeTimer);
		closeTimer = setTimeout(() => {
			flyoutModuleKey = null;
		}, 150);
	}

	function keepFlyoutOpen() {
		clearTimeout(closeTimer);
	}

	function handleFlyoutNavigate() {
		flyoutModuleKey = null;
		onNavigate?.();
	}

	/** Keep the whole flyout in the window (capped at the window height, it scrolls past that). */
	$effect(() => {
		const el = flyoutEl;
		if (!el) return;
		const fit = () => {
			const top = Math.max(8, Math.min(flyoutAnchor, window.innerHeight - el.offsetHeight - 8));
			if (top !== flyoutPos.top) flyoutPos = { ...flyoutPos, top };
		};
		untrack(fit);
		const ro = new ResizeObserver(fit);
		ro.observe(el);
		window.addEventListener('resize', fit);
		return () => {
			ro.disconnect();
			window.removeEventListener('resize', fit);
		};
	});

	let flyoutGroup = $derived(menu.find((g) => g.key === flyoutModuleKey) ?? null);
</script>

{#snippet menuLink(menuItem: MenuList[number], onclick: () => void, extra = '')}
	{@const active = isActive(menuItem.path)}
	<a
		href={menuItem.path}
		title={menuItem.label}
		{onclick}
		class={cn(
			'truncate rounded-md px-2 py-1.5 text-[13px] font-normal transition-colors',
			extra,
			active
				? 'bg-sidebar-accent text-sidebar-accent-foreground'
				: 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
		)}
	>
		{menuItem.label}
	</a>
{/snippet}

{#snippet menuTree(items: MenuList, onclick: () => void, extra = '')}
	{#each nest(items) as node (node.item.key)}
		{#if node.children.length === 0}
			{@render menuLink(node.item, onclick, extra)}
		{:else}
			{@const parentKey = `parent:${node.item.key}`}
			{@const holdsPage = node.children.some((c) => isActive(c.path))}
			{@const parentOpen = isSearching || holdsPage !== flippedParents.has(parentKey)}
			<button
				type="button"
				title={node.item.label}
				aria-expanded={parentOpen}
				onclick={() => toggleParent(parentKey)}
				class={cn(
					'flex items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[13px] font-normal transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
					extra,
					isActive(node.item.path) ? 'text-sidebar-accent-foreground' : 'text-sidebar-foreground/80'
				)}
			>
				<ChevronRight class={cn('size-3 shrink-0 transition-transform', parentOpen && 'rotate-90')} />
				<span class="min-w-0 truncate">{node.item.label}</span>
			</button>
			{#if parentOpen}
				<div class="ml-[0.9rem] flex flex-col gap-0.5 border-l border-sidebar-border pl-2">
					{@render menuTree(node.children, onclick)}
				</div>
			{/if}
		{/if}
	{/each}
{/snippet}

{#if !collapsed}
	<div class="sticky top-0 z-10 bg-sidebar px-2 pt-1 pb-2">
		<div class="relative">
			<SearchIcon class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-sidebar-foreground/50" />
			<Input
				bind:value={search}
				placeholder="Cari menu..."
				class="h-8 border-sidebar-border bg-sidebar-accent/40 pl-8 pr-8 text-sidebar-foreground placeholder:text-sidebar-foreground/50 focus-visible:border-ring"
			/>
			{#if search}
				<button
					type="button"
					onclick={() => (search = '')}
					class="absolute right-2 top-1/2 -translate-y-1/2 text-sidebar-foreground/50 hover:text-sidebar-foreground"
				>
					<XIcon class="size-3.5" />
					<span class="sr-only">Clear</span>
				</button>
			{/if}
		</div>
	</div>
{/if}

<nav class="flex flex-col gap-2.5 py-2">
	{#if showDashboard}
		<a
			href="/dashboard"
			title="Dashboard"
			onclick={handleNavigate}
			class={cn(
				'flex items-center rounded-md text-[13px] font-medium transition-colors',
				collapsed ? 'justify-center py-2' : 'gap-2 px-2 py-1.5',
				dashboardActive
					? 'bg-sidebar-accent text-sidebar-accent-foreground'
					: 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
			)}
		>
			<LayoutDashboard class={collapsed ? 'size-4.5' : 'size-4 shrink-0'} />
			<span class={collapsed ? 'sr-only' : 'truncate'}>Dashboard</span>
		</a>
	{/if}
	{#if filteredMenu.length === 0 && !showDashboard}
		<p class="px-3 py-6 text-center text-sm text-sidebar-foreground/50">Menu tidak ditemukan.</p>
	{/if}
	{#each filteredMenu as group (group.key)}
		{@const byLevel = groupByLevel(group)}
		{@const ungrouped = byLevel.get(0) ?? []}
		{@const moduleOpen = isSearching || !collapsedModules.has(group.key)}
		<div class="flex flex-col gap-0.5">
			{#if collapsed}
				<button
					type="button"
					class={cn(
						'flex justify-center rounded-md py-2 transition-colors',
						flyoutModuleKey === group.key
							? 'bg-sidebar-accent text-sidebar-accent-foreground'
							: 'text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
					)}
					title={group.label}
					onmouseenter={(e) => openFlyout(group.key, e.currentTarget)}
					onmouseleave={scheduleCloseFlyout}
					onfocus={(e) => openFlyout(group.key, e.currentTarget)}
					onblur={scheduleCloseFlyout}
				>
					<group.icon class="size-4.5" />
					<span class="sr-only">{group.label}</span>
				</button>
			{:else}
				<button
					type="button"
					onclick={() => toggleModule(group.key)}
					class="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-bold tracking-wide text-sidebar-foreground/50 uppercase hover:text-sidebar-foreground/80"
				>
					<ChevronRight class={cn('size-3.5 shrink-0 transition-transform', moduleOpen && 'rotate-90')} />
					<group.icon class="size-3.5 shrink-0" />
					<span class="min-w-0 truncate">{group.label}</span>
				</button>

				{#if moduleOpen && (ungrouped.length > 0 || MENU_GROUP_ORDER.some((l) => (byLevel.get(l) ?? []).length > 0))}
					<div class="ml-[1.05rem] flex flex-col gap-0.5 border-l border-sidebar-border pl-2">
						{@render menuTree(ungrouped, handleNavigate)}

						{#each MENU_GROUP_ORDER as level (level)}
							{@const items = byLevel.get(level) ?? []}
							{#if items.length > 0}
								{@const GroupIcon = MENU_GROUP_ICON[level]}
								{@const groupKey = `${group.key}:${level}`}
								{@const groupOpen = isSearching || !collapsedGroups.has(groupKey)}
								<div class="flex flex-col gap-0.5">
									<button
										type="button"
										onclick={() => toggleGroup(groupKey)}
										class="flex items-center gap-1.5 rounded-md px-2 py-1 text-[0.7rem] font-bold tracking-wide text-sidebar-foreground/40 uppercase hover:text-sidebar-foreground/70"
									>
										<ChevronRight class={cn('size-3 shrink-0 transition-transform', groupOpen && 'rotate-90')} />
										<GroupIcon class="size-3 shrink-0" />
										<span class="min-w-0 truncate">{MENU_GROUP_LABEL[level]}</span>
									</button>
									{#if groupOpen}
										<div class="ml-[0.9rem] flex flex-col gap-0.5 border-l border-sidebar-border pl-2">
											{@render menuTree(items, handleNavigate)}
										</div>
									{/if}
								</div>
							{/if}
						{/each}
					</div>
				{/if}
			{/if}
		</div>
	{/each}
</nav>

{#if collapsed && flyoutGroup}
	{@const byLevel = groupByLevel(flyoutGroup)}
	{@const ungrouped = byLevel.get(0) ?? []}
	<div
		bind:this={flyoutEl}
		class="fixed z-50 max-h-[calc(100svh-1rem)] w-56 overflow-y-auto rounded-lg border border-sidebar-border bg-sidebar p-2 text-sidebar-foreground shadow-lg scrollbar-thin"
		style={`top: ${flyoutPos.top}px; left: ${flyoutPos.left}px;`}
		onmouseenter={keepFlyoutOpen}
		onmouseleave={scheduleCloseFlyout}
		role="menu"
		tabindex="-1"
	>
		<p class="flex items-center gap-1.5 px-2 pb-1.5 text-xs font-bold tracking-wide text-sidebar-foreground/60 uppercase">
			<flyoutGroup.icon class="size-3.5 shrink-0" />
			{flyoutGroup.label}
		</p>
		<div class="flex flex-col gap-0.5">
			{@render menuTree(ungrouped, handleFlyoutNavigate)}

			{#each MENU_GROUP_ORDER as level (level)}
				{@const items = byLevel.get(level) ?? []}
				{#if items.length > 0}
					{@const GroupIcon = MENU_GROUP_ICON[level]}
					<div class="flex flex-col gap-0.5 pt-1">
						<p class="flex items-center gap-1.5 px-2 py-1 text-[0.7rem] font-bold tracking-wide text-sidebar-foreground/40 uppercase">
							<GroupIcon class="size-3 shrink-0" />
							{MENU_GROUP_LABEL[level]}
						</p>
						{@render menuTree(items, handleFlyoutNavigate, 'pl-4')}
					</div>
				{/if}
			{/each}
		</div>
	</div>
{/if}
