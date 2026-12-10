<script lang="ts">
	import PanelLeftClose from '@lucide/svelte/icons/panel-left-close';
	import type { ModuleGroup } from '$lib/types';
	import { cn } from '$lib/utils';
	import { Button } from '$lib/components/ui/button';
	import SidebarNav from './sidebar-nav.svelte';
	import { untrack } from 'svelte';
	import {
		LEGACY_WIDTH_KEY,
		SIDEBAR_MAX_WIDTH,
		SIDEBAR_MIN_WIDTH,
		SIDEBAR_WIDTH_COOKIE,
		parseSidebarWidth,
		writeSidebarCookie
	} from '$lib/sidebar-prefs';

	const startYear = 2020;
  	const currentYear = new Date().getFullYear();
	const copyrightText = startYear === currentYear ? `${startYear}` : `${startYear}–${currentYear}`;

	let {
		menu,
		collapsed = false,
		initialWidth = null,
		onToggle
	}: {
		menu: ModuleGroup[];
		collapsed?: boolean;
		/** From the width cookie, read on the server — see $lib/sidebar-prefs. */
		initialWidth?: number | null;
		onToggle?: () => void;
	} = $props();

	// --- Resize -------------------------------------------------------------------------
	// Long menu names ("Scan Hasil Proses Barang Jadi (FG)") don't fit the default width, and
	// what counts as wide enough depends on the screen and on the text-size setting. So the
	// edge can be dragged, and the result is remembered per browser — a layout preference for
	// this screen, not something that should follow the account to a laptop. It is kept in a
	// cookie so the server renders the sidebar at that width to begin with (see sidebar-prefs).
	//
	// `null` means "never resized": the `lg:w-64` class applies, which is in rem and therefore
	// still follows the text-size setting. Once dragged, the width is an explicit pixel value.

	const MIN_WIDTH = SIDEBAR_MIN_WIDTH;
	const MAX_WIDTH = SIDEBAR_MAX_WIDTH;
	const KEY_STEP = 16;

	let width = $state<number | null>(untrack(() => initialWidth));
	let dragging = $state(false);
	let asideEl: HTMLElement | undefined = $state();

	// One-time carry-over from localStorage, where the width lived before it moved to a cookie.
	$effect(() => {
		if (untrack(() => initialWidth) !== null) return;
		try {
			const legacy = parseSidebarWidth(localStorage.getItem(LEGACY_WIDTH_KEY));
			localStorage.removeItem(LEGACY_WIDTH_KEY);
			if (legacy === null) return;
			width = legacy;
			save(legacy);
		} catch {
			// storage unavailable — nothing to carry over
		}
	});

	function clamp(value: number) {
		// Never wider than half the window, so a width saved on a big monitor can't swallow
		// the content area on a smaller one.
		const max = Math.min(MAX_WIDTH, Math.floor(window.innerWidth / 2));
		return Math.round(Math.min(Math.max(value, MIN_WIDTH), max));
	}

	function save(value: number | null) {
		writeSidebarCookie(SIDEBAR_WIDTH_COOKIE, value === null ? null : String(value));
	}

	let startX = 0;
	let startWidth = 0;

	function onPointerDown(e: PointerEvent) {
		if (e.button !== 0 || !asideEl) return;
		e.preventDefault();
		startX = e.clientX;
		startWidth = asideEl.getBoundingClientRect().width;
		dragging = true;
		// Capture keeps the drag alive when the cursor outruns the thin handle. Some pointer
		// sources refuse it; the drag still works without it, so a refusal must not abort here.
		try {
			(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		} catch {
			// continue uncaptured
		}
	}

	function onPointerMove(e: PointerEvent) {
		if (!dragging) return;
		width = clamp(startWidth + e.clientX - startX);
	}

	function onPointerUp(e: PointerEvent) {
		if (!dragging) return;
		dragging = false;
		// Saved before touching capture, so a pointer that was never captured can't cost the
		// width the user just chose.
		save(width);
		const el = e.currentTarget as HTMLElement;
		if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
	}

	function resetWidth() {
		width = null;
		save(null);
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		e.preventDefault();
		const current = width ?? asideEl?.getBoundingClientRect().width ?? 256;
		width = clamp(current + (e.key === 'ArrowRight' ? KEY_STEP : -KEY_STEP));
		save(width);
	}
</script>

<!-- Stops text getting selected across the page while the edge is being dragged. -->
<svelte:body class:select-none={dragging} />

<aside
	bind:this={asideEl}
	class={cn(
		'relative hidden lg:flex lg:shrink-0 lg:flex-col lg:border-r lg:bg-sidebar lg:text-sidebar-foreground',
		// The width animation is for collapse/expand; left on while dragging it makes the edge
		// trail behind the cursor.
		!dragging && 'lg:transition-[width] lg:duration-200',
		collapsed ? 'lg:w-16' : width === null && 'lg:w-64'
	)}
	style={!collapsed && width !== null ? `width: ${width}px` : undefined}
>
	<div class={cn('flex h-14 items-center border-b border-sidebar-border', collapsed ? 'justify-center px-2' : 'gap-2 px-4')}>
		{#if collapsed}
			<Button
				variant="ghost"
				size="icon"
				class="size-9 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
				onclick={onToggle}
				title="Buka sidebar"
			>
				<img src="/images/logo.png" alt="" class="size-5 object-contain" />
				<span class="sr-only">Buka sidebar</span>
			</Button>
		{:else}
			<img src="/images/logo.png" alt="Jaya Kelana ERP System" class="size-8 shrink-0 object-contain" />
			<span class="min-w-0 flex-1 truncate font-bold tracking-tight">Jaya Kelana ERP System</span>
			<Button
				variant="ghost"
				size="icon"
				class="size-7 shrink-0 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
				onclick={onToggle}
				title="Tutup sidebar"
			>
				<PanelLeftClose class="size-4" />
				<span class="sr-only">Tutup sidebar</span>
			</Button>
		{/if}
	</div>
	<div class="flex-1 overflow-y-auto overflow-x-hidden px-2 pb-4 scrollbar-thin">
		<SidebarNav {menu} {collapsed} />
	</div>
	{#if !collapsed}
		<div class="border-t border-sidebar-border px-3 py-2.5">
			<p class="truncate text-center text-[0.7rem] text-sidebar-foreground/40">
				&copy; {copyrightText} PT. PowerGEN Infotech System
			</p>
		</div>

		<!-- Wider than the visible line so it's easy to grab; straddles the border. -->
		<!-- A focusable separator with aria-valuenow is the ARIA "window splitter" pattern, which is
		     interactive; the lint rules below assume every separator is decorative. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<div
			role="separator"
			aria-orientation="vertical"
			aria-label="Ubah lebar sidebar"
			aria-valuemin={MIN_WIDTH}
			aria-valuemax={MAX_WIDTH}
			aria-valuenow={width ?? undefined}
			tabindex="0"
			title="Geser untuk mengubah lebar · klik dua kali untuk kembali ke lebar bawaan"
			class="group absolute inset-y-0 -right-1.5 z-20 w-3 cursor-col-resize touch-none outline-none"
			onpointerdown={onPointerDown}
			onpointermove={onPointerMove}
			onpointerup={onPointerUp}
			onpointercancel={onPointerUp}
			ondblclick={resetWidth}
			onkeydown={onKeydown}
		>
			<div
				class={cn(
					'mx-auto h-full w-0.5 transition-colors group-hover:bg-primary/50 group-focus-visible:bg-primary',
					dragging && 'bg-primary'
				)}
			></div>
		</div>
	{/if}
</aside>
