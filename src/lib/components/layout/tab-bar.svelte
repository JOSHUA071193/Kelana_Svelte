<script lang="ts">
	import { goto } from '$app/navigation';
	import { flip } from 'svelte/animate';
	import type { ModuleGroup, SessionUser } from '$lib/types';
	import { mergeProps } from 'bits-ui';
	import Tip from '$lib/components/shared/tip.svelte';
	import MobileNav from './mobile-nav.svelte';
	import TopbarActions from './topbar-actions.svelte';
	import { tabState, activateTab, closeTab, closeAllTabs, moveTab, type OpenTab } from '$lib/tabs.svelte';
	import { zenModeState, toggleZenMode } from '$lib/zen-mode.svelte';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { Button } from '$lib/components/ui/button';
	import { cn } from '$lib/utils';
	import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
	import FileText from '@lucide/svelte/icons/file-text';
	import X from '@lucide/svelte/icons/x';
	import ListX from '@lucide/svelte/icons/list-x';
	import Maximize2 from '@lucide/svelte/icons/maximize-2';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';

	let { menu, user }: { menu: ModuleGroup[]; user: SessionUser } = $props();

	let hasClosableTabs = $derived(tabState.tabs.some((t) => !t.pinned));

	function iconFor(key: string) {
		if (key === 'dashboard') return LayoutDashboard;
		for (const group of menu) {
			for (const item of group.menus) {
				if (item.key === key) return group.icon;
			}
		}
		return FileText;
	}

	function select(tab: OpenTab) {
		const href = activateTab(tab.key);
		if (href) goto(href);
	}

	function close(e: MouseEvent, key: string) {
		e.stopPropagation();
		const href = closeTab(key);
		if (href) goto(href);
	}

	function closeAll() {
		const href = closeAllTabs();
		if (href) goto(href);
	}

	// --- Overflow -----------------------------------------------------------
	// Rather than a horizontal scrollbar eating space, tabs that don't fit are simply clipped (no
	// scroll) and reachable instead through a dropdown listing every open tab — tabs keep their
	// original order and never reshuffle just because one becomes active, so clicking a tab never
	// moves it.
	const stripId = `tabstrip-${Math.random().toString(36).slice(2)}`;
	let hasOverflow = $state(false);
	let overflowMenuOpen = $state(false);

	function measureOverflow() {
		const el = document.getElementById(stripId);
		if (!el) return;
		hasOverflow = el.scrollWidth > el.clientWidth + 1;
	}

	$effect(() => {
		void tabState.tabs;
		if (typeof window === 'undefined') return;
		requestAnimationFrame(measureOverflow);
	});

	$effect(() => {
		if (typeof window === 'undefined') return;
		const el = document.getElementById(stripId);
		if (!el) return;
		const observer = new ResizeObserver(() => requestAnimationFrame(measureOverflow));
		observer.observe(el);
		return () => observer.disconnect();
	});

	// A tab picked from the dropdown may be one the strip has clipped. The strip slides just far
	// enough to show it (order untouched), leaving the pinned Dashboard tab in place at the left.
	function reveal(key: string | null) {
		const strip = document.getElementById(stripId);
		if (!strip || !key) return;
		const children = Array.from(strip.children) as HTMLElement[];
		const el = children.find((c) => c.dataset.tab === key);
		if (!el || el.dataset.pinned === 'true') return;
		const pinned = children.find((c) => c.dataset.pinned === 'true');
		const left = pinned?.offsetWidth ?? 0;
		if (el.offsetLeft < strip.scrollLeft + left) strip.scrollLeft = el.offsetLeft - left;
		else if (el.offsetLeft + el.offsetWidth > strip.scrollLeft + strip.clientWidth)
			strip.scrollLeft = el.offsetLeft + el.offsetWidth - strip.clientWidth;
	}

	$effect(() => {
		const key = tabState.activeKey;
		void tabState.tabs;
		if (typeof window === 'undefined') return;
		requestAnimationFrame(() => reveal(key));
	});

	function selectFromMenu(tab: OpenTab) {
		overflowMenuOpen = false;
		select(tab);
	}

	function closeFromMenu(e: MouseEvent, key: string) {
		e.stopPropagation();
		close(e, key);
	}

	// --- Drag to reorder ------------------------------------------------------
	// Press-and-drag a tab left/right to reposition it, like a browser tab strip. A plain click (no
	// real movement) still selects the tab as normal — only a genuine drag past the threshold hijacks
	// the click that follows it, via the same suppress-next-click trick the DataTable's drag-to-scroll
	// uses. Pinned tabs (Dashboard) aren't draggable and always stay put at the front. Reorders are
	// throttled to one per animation frame (rather than one per raw pointermove) and animated with
	// `flip` so tabs slide into their new slot instead of snapping there instantly.
	const DRAG_THRESHOLD = 4;
	const REORDER_DURATION = 180;
	let draggingKey = $state<string | null>(null);
	let dragStartX = 0;
	let didDrag = false;
	let pendingClientX = 0;
	let moveScheduled = false;

	function suppressNextClick(ev: MouseEvent) {
		ev.preventDefault();
		ev.stopPropagation();
		window.removeEventListener('click', suppressNextClick, true);
	}

	function onTabPointerDown(e: PointerEvent, tab: OpenTab) {
		if (tab.pinned || e.button !== 0) return;
		draggingKey = tab.key;
		dragStartX = e.clientX;
		didDrag = false;
		window.addEventListener('pointermove', onTabPointerMove);
		window.addEventListener('pointerup', onTabPointerUp);
	}

	function applyReorder() {
		moveScheduled = false;
		if (!draggingKey) return;
		const strip = document.getElementById(stripId);
		if (!strip) return;
		// offsetLeft/offsetWidth (the resting layout box) rather than getBoundingClientRect (which
		// includes the live `transform` of any sibling still mid-flip-animation) — otherwise a tab
		// still sliding into place reads at its in-between animated position instead of its resting
		// one, shifting the crossing threshold and making the drag feel different left vs right.
		const children = Array.from(strip.children) as HTMLElement[];
		const relativeX = pendingClientX - strip.getBoundingClientRect().left + strip.scrollLeft;
		let targetIndex = children.length - 1;
		let acc = 0;
		for (let i = 0; i < children.length; i++) {
			const width = children[i].offsetWidth;
			if (relativeX < acc + width / 2) {
				targetIndex = i;
				break;
			}
			acc += width;
		}
		moveTab(draggingKey, targetIndex);
	}

	function onTabPointerMove(e: PointerEvent) {
		if (!draggingKey) return;
		if (!didDrag && Math.abs(e.clientX - dragStartX) > DRAG_THRESHOLD) didDrag = true;
		if (!didDrag) return;
		pendingClientX = e.clientX;
		if (!moveScheduled) {
			moveScheduled = true;
			requestAnimationFrame(applyReorder);
		}
	}

	function onTabPointerUp() {
		window.removeEventListener('pointermove', onTabPointerMove);
		window.removeEventListener('pointerup', onTabPointerUp);
		if (didDrag) window.addEventListener('click', suppressNextClick, true);
		draggingKey = null;
	}
</script>

<div class="flex items-stretch border-b bg-muted/30 pl-1 lg:pl-2">
	<MobileNav {menu} />
	<div
		id={stripId}
		class={cn('relative flex flex-1 items-stretch gap-0.5 overflow-hidden', draggingKey && 'select-none')}
	>
		{#each tabState.tabs as tab (tab.key)}
			{@const Icon = iconFor(tab.key)}
			{@const active = tabState.activeKey === tab.key}
			<div
				data-tab={tab.key}
				data-pinned={tab.pinned ? 'true' : undefined}
				onpointerdown={(e) => onTabPointerDown(e, tab)}
				animate:flip={{ duration: REORDER_DURATION }}
				class={cn(
					'group flex shrink-0 items-center border-b-2 transition-colors',
					// The pinned tab stays at the left when the strip slides, over an opaque copy of the bar's tint.
					tab.pinned && 'sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_30%,var(--background))]',
					// touch-none: a finger dragging a tab reorders it instead of trying to scroll the page.
					!tab.pinned && 'cursor-grab touch-none',
					draggingKey === tab.key && 'opacity-50',
					active ? 'border-primary bg-background' : 'border-transparent hover:bg-background/60'
				)}
			>
				<button
					type="button"
					onclick={() => select(tab)}
					class={cn(
						'flex items-center gap-1.5 py-2 pr-1 pl-3 text-sm whitespace-nowrap',
						active ? 'font-medium text-foreground' : 'text-muted-foreground group-hover:text-foreground'
					)}
				>
					<Icon class="size-3.5 shrink-0" />
					<span class="max-w-[160px] truncate">{tab.label}</span>
				</button>
				{#if !tab.pinned}
					<Tip label="Tutup tab">
						{#snippet children(tip)}
							<button
								{...tip}
								type="button"
								onclick={(e) => close(e, tab.key)}
								class="mr-1.5 rounded p-0.5 text-muted-foreground opacity-0 hover:bg-muted hover:text-foreground group-hover:opacity-100"
								aria-label="Tutup tab"
							>
								<X class="size-3.5" />
							</button>
						{/snippet}
					</Tip>
				{/if}
			</div>
		{/each}
	</div>
	<div class="flex shrink-0 items-center gap-0.5 border-l px-1">
		{#if hasOverflow}
			<DropdownMenu.Root bind:open={overflowMenuOpen}>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Tip label="Semua tab">
							{#snippet children(tip)}
								<Button {...mergeProps(props, tip)} type="button" variant="ghost" size="icon" class="size-8" aria-label="Semua tab">
									<ChevronDown class="size-3.5" />
								</Button>
							{/snippet}
						</Tip>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class="w-64 p-1">
					<div class="flex max-h-[70svh] flex-col gap-0.5 overflow-y-auto">
						{#each tabState.tabs as tab (tab.key)}
							{@const Icon = iconFor(tab.key)}
							{@const active = tabState.activeKey === tab.key}
							<div class={cn('flex items-center gap-1 rounded-sm', active && 'bg-accent')}>
								<button
									type="button"
									onclick={() => selectFromMenu(tab)}
									class="flex min-w-0 flex-1 items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm"
								>
									<Icon class="size-3.5 shrink-0 text-muted-foreground" />
									<span class={cn('min-w-0 flex-1 truncate', active && 'font-medium')}>{tab.label}</span>
								</button>
								{#if !tab.pinned}
									<button
										type="button"
										onclick={(e) => closeFromMenu(e, tab.key)}
										class="mr-1 shrink-0 rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground"
										title="Tutup tab"
									>
										<X class="size-3.5" />
									</button>
								{/if}
							</div>
						{/each}
					</div>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		{/if}
		{#if hasClosableTabs}
			<Tip label="Tutup semua tab">
				{#snippet children(tip)}
					<button
						{...tip}
						type="button"
						onclick={closeAll}
						class="hidden rounded p-1.5 text-muted-foreground hover:bg-background hover:text-foreground sm:block"
						aria-label="Tutup semua tab"
					>
						<ListX class="size-3.5" />
					</button>
				{/snippet}
			</Tip>
		{/if}
		<Tip label={zenModeState.active ? 'Keluar dari tampilan maksimal' : 'Maksimalkan area konten'}>
			{#snippet children(tip)}
				<button
					{...tip}
					type="button"
					onclick={toggleZenMode}
					class="rounded p-1.5 text-muted-foreground hover:bg-background hover:text-foreground"
					aria-label={zenModeState.active ? 'Keluar dari tampilan maksimal' : 'Maksimalkan area konten'}
				>
					<Maximize2 class="size-3.5" />
				</button>
			{/snippet}
		</Tip>
	</div>
	<div class="flex shrink-0 items-center border-l px-2">
		<TopbarActions {user} compact />
	</div>
</div>
