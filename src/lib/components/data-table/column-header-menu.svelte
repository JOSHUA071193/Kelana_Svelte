<script lang="ts" module>
	const SIZE_KEY = 'kelana-filter-menu-size';
	const MENU_MIN_W = 256;
	const MENU_MAX_W = 720;
	const LIST_MIN_H = 120;
	const LIST_MAX_H = 640;
	const DEFAULT_SIZE = { w: MENU_MIN_W, h: 192 };

	/**
	 * Menu width and checklist height, dragged from the menu's corner like Excel's filter
	 * dropdown. Shared by every column menu and remembered per browser: whoever widens it for
	 * long customer names wants it that wide on the next column too.
	 */
	const menuSize = $state({ ...DEFAULT_SIZE, loaded: false });

	function loadMenuSize() {
		if (menuSize.loaded) return;
		menuSize.loaded = true;
		try {
			const saved = JSON.parse(localStorage.getItem(SIZE_KEY) ?? 'null');
			if (Number.isFinite(saved?.w)) menuSize.w = Math.min(MENU_MAX_W, Math.max(MENU_MIN_W, saved.w));
			if (Number.isFinite(saved?.h)) menuSize.h = Math.min(LIST_MAX_H, Math.max(LIST_MIN_H, saved.h));
		} catch {
			// Storage blocked or unreadable — the default size is fine.
		}
	}

	function saveMenuSize() {
		try {
			localStorage.setItem(SIZE_KEY, JSON.stringify({ w: menuSize.w, h: menuSize.h }));
		} catch {
			// Not persisted; the size still holds for this page.
		}
	}
</script>

<script lang="ts" generics="T">
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import DateField from '$lib/components/shared/date-field.svelte';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import * as Select from '$lib/components/ui/select';
	import { formatDate, formatNumber } from '$lib/format';
	import { SORT_LABELS, FILTER_SECTION_LABEL, FILTER_OPS, DATE_RANGE_PRESETS, decodeToken, hasColumnFilter } from './filter-ops';
	import { decodeOneOfValues, encodeOneOf, type DistinctResult } from '$lib/table-filter';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ListFilter from '@lucide/svelte/icons/list-filter';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import SearchIcon from '@lucide/svelte/icons/search';
	import Pin from '@lucide/svelte/icons/pin';
	import PinOff from '@lucide/svelte/icons/pin-off';
	import { cn } from '$lib/utils';
	import { untrack } from 'svelte';
	import type { DataTableColumn } from './types';

	let {
		column,
		sortDir,
		filterToken = '',
		rows,
		frozenLeft = false,
		frozenRight = false,
		canFreeze = true,
		loadOptions,
		onSort,
		onApply,
		onFreezeLeft,
		onFreezeRight
	}: {
		column: DataTableColumn;
		sortDir: 'asc' | 'desc' | null;
		filterToken?: string;
		rows: T[];
		/** True if this column is the current left-freeze boundary (it and every column to its left are pinned). */
		frozenLeft?: boolean;
		/** True if this column is the current right-freeze boundary (it and every column to its right are pinned). */
		frozenRight?: boolean;
		/** Whether the table currently overflows horizontally — freezing is a no-op (and hidden) otherwise. */
		canFreeze?: boolean;
		/**
		 * Where the checklist's values come from on a list that pages on the server. `rows` there
		 * is only the page on screen, so a checklist built from it offers a handful of values out
		 * of thousands. When given, the values are fetched as the menu opens (and again as the
		 * search box is typed into) instead.
		 */
		loadOptions?: (q: string) => Promise<DistinctResult>;
		onSort: (dir: 'asc' | 'desc') => void;
		onApply: (token: string) => void;
		onFreezeLeft: () => void;
		onFreezeRight: () => void;
	} = $props();

	const type = $derived(column.type ?? 'text');
	const ops = $derived(FILTER_OPS[type]);
	/** Type-aware conditions (Text / Number / Date Filters): text-filter columns, and every date / number column with a filter. */
	const showConditions = $derived(
		column.filter === 'text' || ((type === 'date' || type === 'number') && column.filter !== 'select' && hasColumnFilter(column))
	);

	let open = $state(false);

	// Advanced-filter draft state.
	let advOp = $state('');
	let advValue = $state('');
	let advValue2 = $state('');

	// Checklist draft state.
	let checked = $state<Set<string>>(new Set());

	// --- Server-side values ---------------------------------------------------------------

	const remote = $derived(!!loadOptions && column.filter === 'text' && !column.filterOptions);

	let remoteValues = $state<string[]>([]);
	let remoteTotal = $state(0);
	let remoteTruncated = $state(false);
	let remoteLoading = $state(false);
	let remoteError = $state(false);
	let remoteQuery = $state('');
	let remoteTimer: ReturnType<typeof setTimeout> | undefined;
	// Only the newest response may land: typing quickly fires several requests out of order.
	let remoteSeq = 0;

	async function fetchRemote(q: string) {
		if (!loadOptions) return;
		const mine = ++remoteSeq;
		remoteLoading = true;
		remoteError = false;
		try {
			const result = await loadOptions(q);
			if (mine !== remoteSeq) return;
			remoteValues = result.options.map((o) => o.value);
			remoteTotal = result.total;
			remoteTruncated = result.truncated;
		} catch {
			if (mine === remoteSeq) remoteError = true;
		} finally {
			if (mine === remoteSeq) remoteLoading = false;
		}
	}

	function onRemoteSearch(value: string) {
		remoteQuery = value;
		if (remoteTimer) clearTimeout(remoteTimer);
		remoteTimer = setTimeout(() => void fetchRemote(value), 300);
	}

	$effect(() => {
		if (!open) return;
		const decoded = decodeToken(filterToken || '');
		if (decoded.op === 'oneof') {
			checked = new Set(decodeOneOfValues(decoded.value));
			advOp = ops[0]?.value ?? '';
			advValue = '';
			advValue2 = '';
		} else if (decoded.op === 'in') {
			checked = new Set(decoded.value ? decoded.value.split(',') : []);
			advOp = ops[0]?.value ?? '';
			advValue = '';
			advValue2 = '';
		} else {
			checked = new Set();
			advOp = decoded.op;
			const opDef = ops.find((o) => o.value === decoded.op);
			if (opDef?.range) {
				const [a, b] = decoded.value.split(',');
				advValue = a ?? '';
				advValue2 = b ?? '';
			} else {
				advValue = decoded.value;
				advValue2 = '';
			}
		}

		// Untracked: the parent usually hands `loadOptions` over as a fresh arrow on every render,
		// and tracking it would refetch — and reset the ticks above — each time the page behind
		// the open menu re-rendered.
		if (untrack(() => remote)) {
			remoteQuery = '';
			untrack(() => void fetchRemote(''));
		}
	});

	function labelFor(raw: string): string {
		if (raw === '') return '(Kosong)';
		if (column.format) return column.format(type === 'number' ? Number(raw) : raw);
		if (type === 'date') return formatDate(raw);
		if (type === 'number') return formatNumber(Number(raw));
		return raw;
	}

	const checklistOptions = $derived.by(() => {
		if (column.filterOptions) return column.filterOptions;
		if (column.filter !== 'text') return [];
		// Already distinct and ordered by the server (empty first, then numbers numerically, then text).
		if (remote) return remoteValues.map((value) => ({ value, label: labelFor(value) }));

		const seen = new Map<string, string>();
		for (const r of rows) {
			const raw = (r as Record<string, unknown>)[column.key];
			if (raw === undefined || raw === null || raw === '') continue;
			const key = String(raw);
			if (seen.has(key)) continue;
			const label = column.format
				? column.format(raw)
				: type === 'date'
					? formatDate(key)
					: type === 'number'
						? formatNumber(Number(raw))
						: key;
			seen.set(key, label);
		}
		const entries = [...seen.entries()];
		entries.sort((a, b) => {
			if (type === 'number') return Number(a[0]) - Number(b[0]);
			if (type === 'date') return new Date(a[0]).getTime() - new Date(b[0]).getTime();
			return a[1].localeCompare(b[1]);
		});
		return entries.map(([value, label]) => ({ value, label }));
	});

	const allVisibleChecked = $derived(
		checklistOptions.length > 0 && checklistOptions.every((o) => checked.has(o.value))
	);

	function toggleChecked(v: string, isChecked: boolean) {
		const next = new Set(checked);
		if (isChecked) next.add(v);
		else next.delete(v);
		checked = next;
	}

	// Acts on the values currently listed. While the search box narrows the list, values ticked
	// earlier but not shown right now stay ticked rather than being silently dropped.
	function toggleAll(isChecked: boolean) {
		const next = new Set(checked);
		for (const o of checklistOptions) {
			if (isChecked) next.add(o.value);
			else next.delete(o.value);
		}
		checked = next;
	}

	function applyChecklist() {
		if (remote) {
			// Every value ticked, with nothing hidden by the limit or the search box, is the same
			// as no filter — apply it as that, so the chip doesn't list the whole column.
			const everything =
				!remoteTruncated &&
				!remoteQuery.trim() &&
				checklistOptions.length > 0 &&
				checklistOptions.every((o) => checked.has(o.value)) &&
				checked.size === checklistOptions.length;
			onApply(checked.size === 0 || everything ? '' : encodeOneOf([...checked]));
			open = false;
			return;
		}
		// Enum columns (a fixed filterOptions list) match exactly. With the legacy substring
		// token, ticking "Active" also matched "Inactive" because one contains the other.
		// Free-text checklists built from the rows on screen keep the substring behaviour they
		// have always had.
		if (column.filterOptions) {
			onApply(checked.size ? encodeOneOf([...checked]) : '');
		} else {
			onApply([...checked].join(','));
		}
		open = false;
	}

	function resetAll() {
		onApply('');
		open = false;
	}

	function applyAdvanced() {
		const opDef = ops.find((o) => o.value === advOp);
		if (!opDef) return;
		if (!opDef.needsValue) {
			onApply(`${advOp}:1`);
			open = false;
			return;
		}
		if (opDef.range) {
			// A range may be open on one side: only "Dari" = from that day / value on, only "Sampai" = up to it.
			if (!advValue && !advValue2) return;
			onApply(`${advOp}:${advValue},${advValue2}`);
		} else {
			if (!advValue) return;
			onApply(`${advOp}:${advValue}`);
		}
		open = false;
	}

	function applyDatePreset(range: () => [string, string]) {
		const [start, end] = range();
		onApply(`dbetween:${start},${end}`);
		open = false;
	}

	const hasFilter = $derived(!!filterToken);
	function toNumber(raw: string): number | null {
		const n = raw === '' ? NaN : Number(raw);
		return Number.isFinite(n) ? n : null;
	}
	const activeOp = $derived(ops.find((o) => o.value === advOp));
	const showChecklist = $derived(remote || checklistOptions.length > 0);

	$effect(() => {
		if (open) loadMenuSize();
	});

	// Corner drag: right grows the menu, down grows the checklist. Pointer capture keeps the drag
	// alive when the cursor leaves the grip, which it does straight away on a fast pull.
	let drag: { x: number; y: number; w: number; h: number } | null = null;

	function onGripDown(e: PointerEvent) {
		e.preventDefault();
		e.stopPropagation();
		drag = { x: e.clientX, y: e.clientY, w: menuSize.w, h: menuSize.h };
		try {
			(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		} catch {
			// Synthetic pointers can't be captured; the drag still works while over the grip.
		}
	}

	function onGripMove(e: PointerEvent) {
		if (!drag) return;
		const maxW = Math.min(MENU_MAX_W, window.innerWidth - 16);
		menuSize.w = Math.round(Math.min(maxW, Math.max(MENU_MIN_W, drag.w + e.clientX - drag.x)));
		menuSize.h = Math.round(Math.min(LIST_MAX_H, Math.max(LIST_MIN_H, drag.h + e.clientY - drag.y)));
	}

	function onGripUp() {
		if (!drag) return;
		drag = null;
		saveMenuSize();
	}
</script>

<DropdownMenu.Root bind:open>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<button
				{...props}
				type="button"
				class={cn(
					'flex w-full items-center gap-1 rounded-sm px-0.5 py-0.5 text-left transition-colors hover:text-foreground',
					'justify-center'
				)}
				data-tip={`${column.label}\nKlik untuk ${[
					column.sortable && 'urutkan',
					hasColumnFilter(column) &&
						(type === 'date' ? 'filter rentang tanggal' : type === 'number' ? 'filter rentang nilai' : 'filter'),
					(canFreeze || frozenLeft || frozenRight) && 'freeze'
				]
					.filter(Boolean)
					.join(' / ')} kolom ini`}
			>
				<span class="truncate">{column.label}</span>
				{#if sortDir === 'asc'}
					<ArrowUp class="size-3.5 shrink-0" />
				{:else if sortDir === 'desc'}
					<ArrowDown class="size-3.5 shrink-0" />
				{/if}
				{#if hasFilter}
					<ListFilter class="size-3.5 shrink-0 text-primary" />
				{/if}
				<ChevronDown class="size-3 shrink-0 text-muted-foreground/60" />
			</button>
		{/snippet}
	</DropdownMenu.Trigger>
	<!--
		A column: when the room on screen is short, the checklist (the one part that scrolls) gives up
		height first. Below its minimum the menu itself scrolls, with the checklist's Apply pinned to
		the bottom edge.
	-->
	<DropdownMenu.Content align="start" class="relative flex flex-col p-1.5" style="width: {menuSize.w}px">
		{#if column.sortable}
			<button
				type="button"
				class="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
				onclick={() => {
					onSort('asc');
					open = false;
				}}
			>
				{SORT_LABELS[type][0]}
			</button>
			<button
				type="button"
				class="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
				onclick={() => {
					onSort('desc');
					open = false;
				}}
			>
				{SORT_LABELS[type][1]}
			</button>
		{/if}

		{#if canFreeze || frozenLeft || frozenRight}
			<div class="my-1.5 border-t"></div>
			{#if canFreeze || frozenLeft}
				<button
					type="button"
					class="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
					onclick={() => {
						onFreezeLeft();
						open = false;
					}}
				>
					{#if frozenLeft}
						<PinOff class="size-3.5" />
						Unfreeze
					{:else}
						<Pin class="size-3.5" />
						Freeze Left
					{/if}
				</button>
			{/if}
			{#if canFreeze || frozenRight}
				<button
					type="button"
					class="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
					onclick={() => {
						onFreezeRight();
						open = false;
					}}
				>
					{#if frozenRight}
						<PinOff class="size-3.5" />
						Unfreeze
					{:else}
						<Pin class="size-3.5" />
						Freeze Right
					{/if}
				</button>
			{/if}
		{/if}

		{#if showConditions}
			<div class="my-1.5 border-t"></div>
			<p class="flex items-center gap-1.5 px-2 pb-1 text-xs font-medium text-muted-foreground">
				<ListFilter class="size-3" />
				{FILTER_SECTION_LABEL[type]}
			</p>
			<div class="px-2 pb-2">
				<Select.Root type="single" value={advOp} onValueChange={(v) => v && (advOp = v)}>
					<Select.Trigger class="h-8 w-full text-xs">
						{ops.find((o) => o.value === advOp)?.label ?? ''}
					</Select.Trigger>
					<Select.Content>
						{#each ops as op (op.value)}
							<Select.Item value={op.value} label={op.label} />
						{/each}
					</Select.Content>
				</Select.Root>
			</div>
			{#if activeOp?.needsValue}
				<div class="flex items-center gap-1.5 px-2 pb-2">
					{#if type === 'number'}
						<!-- The filter token carries a plain number ("1250.5"); the field shows it masked. -->
						{#if activeOp.range}
							<div class="grid min-w-0 flex-1 gap-1.5">
								<div class="grid gap-1">
									<span class="text-[11px] text-muted-foreground">Dari nilai</span>
									<MaskedNumberInput
										bind:value={() => toNumber(advValue), (v) => (advValue = v === null ? '' : String(v))}
										decimals={2}
										allowNegative
										class="h-8 text-xs"
										onkeydown={(e) => e.stopPropagation()}
									/>
								</div>
								<div class="grid gap-1">
									<span class="text-[11px] text-muted-foreground">Sampai nilai</span>
									<MaskedNumberInput
										bind:value={() => toNumber(advValue2), (v) => (advValue2 = v === null ? '' : String(v))}
										decimals={2}
										allowNegative
										class="h-8 text-xs"
										onkeydown={(e) => e.stopPropagation()}
									/>
								</div>
								<p class="text-[11px] leading-tight text-muted-foreground">
									Kosongkan salah satu untuk rentang terbuka (minimal / maksimal nilai itu).
								</p>
							</div>
						{:else}
							<MaskedNumberInput
								bind:value={() => toNumber(advValue), (v) => (advValue = v === null ? '' : String(v))}
								decimals={2}
								allowNegative
								class="h-8 text-xs"
								onkeydown={(e) => e.stopPropagation()}
							/>
						{/if}
					{:else if type === 'date'}
						<!-- Same guarded date input as every form; keys stay in the field, not the menu's type-ahead. -->
						<!-- svelte-ignore a11y_no_static_element_interactions -->
						<div class="grid min-w-0 flex-1 gap-1.5" onkeydown={(e) => e.stopPropagation()}>
							{#if activeOp.range}
								<div class="grid gap-1">
									<span class="text-[11px] text-muted-foreground">Dari tanggal</span>
									<DateField bind:value={advValue} class="h-8 text-xs" />
								</div>
								<div class="grid gap-1">
									<span class="text-[11px] text-muted-foreground">Sampai tanggal</span>
									<DateField bind:value={advValue2} class="h-8 text-xs" />
								</div>
								<p class="text-[11px] leading-tight text-muted-foreground">
									Kosongkan salah satu untuk rentang terbuka (mulai / sampai tanggal itu).
								</p>
							{:else}
								<DateField bind:value={advValue} class="h-8 text-xs" />
							{/if}
						</div>
					{:else}
						<Input value={advValue} oninput={(e) => (advValue = e.currentTarget.value)} class="h-8 text-xs" />
						{#if activeOp.range}
							<span class="text-xs text-muted-foreground">-</span>
							<Input value={advValue2} oninput={(e) => (advValue2 = e.currentTarget.value)} class="h-8 text-xs" />
						{/if}
					{/if}
				</div>
			{/if}
			{#if type === 'date'}
				<div class="flex flex-wrap gap-1 px-2 pb-2">
					{#each DATE_RANGE_PRESETS as preset (preset.label)}
						<button
							type="button"
							class="rounded-md border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
							onclick={() => applyDatePreset(preset.range)}
						>
							{preset.label}
						</button>
					{/each}
				</div>
			{/if}
			<div class="flex items-center justify-between gap-2 px-2 pb-2">
				<Button type="button" variant="ghost" size="sm" class="h-7 px-2 text-xs" onclick={resetAll}>Reset</Button>
				<Button type="button" size="sm" class="h-7 px-2 text-xs" onclick={applyAdvanced}>Apply</Button>
			</div>
		{/if}

		{#if showChecklist}
			<div class="my-1.5 border-t"></div>
			{#if remote}
				<!-- Stops the dropdown's type-ahead from grabbing keystrokes meant for this box. -->
				<div class="relative px-2 pb-1.5">
					<SearchIcon class="pointer-events-none absolute top-1/2 left-4 size-3.5 -translate-y-[60%] text-muted-foreground" />
					<Input
						value={remoteQuery}
						oninput={(e) => onRemoteSearch(e.currentTarget.value)}
						onkeydown={(e) => e.stopPropagation()}
						placeholder="Cari nilai..."
						class="h-8 pl-7 text-xs"
					/>
				</div>
			{/if}

			{#if remote && remoteLoading && checklistOptions.length === 0}
				<p class="flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground">
					<LoaderCircle class="size-3.5 animate-spin" /> Memuat nilai...
				</p>
			{:else if remote && remoteError}
				<p class="px-2 py-2 text-xs text-destructive">Gagal memuat nilai. Buka ulang menu ini.</p>
			{:else if checklistOptions.length === 0}
				<p class="px-2 py-2 text-xs text-muted-foreground">Tidak ada nilai yang cocok.</p>
			{:else}
				<label class="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-sm font-normal hover:bg-accent">
					<Checkbox checked={allVisibleChecked} onCheckedChange={(v) => toggleAll(v === true)} />
					<span class="font-medium">(Select All)</span>
					{#if remote && remoteLoading}
						<LoaderCircle class="ml-auto size-3.5 animate-spin text-muted-foreground" />
					{/if}
				</label>
				<!-- Scrolls both ways: long values stay whole on one line instead of being cut off. -->
				<div class="min-h-28 overflow-auto" style="max-height: {menuSize.h}px">
					<div class="flex w-max min-w-full flex-col gap-0.5">
						{#each checklistOptions as opt (opt.value)}
							<label
								class="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-sm font-normal hover:bg-accent"
								title={opt.label}
							>
								<Checkbox checked={checked.has(opt.value)} onCheckedChange={(c) => toggleChecked(opt.value, c === true)} />
								<span class={cn('whitespace-nowrap', opt.value === '' && 'text-muted-foreground italic')}>{opt.label}</span>
							</label>
						{/each}
					</div>
				</div>
				{#if remote && remoteTruncated}
					<p class="px-2 pt-1.5 text-[11px] leading-tight text-muted-foreground">
						Menampilkan {checklistOptions.length} dari {remoteTotal} nilai — ketik di kotak cari untuk mempersempit.
					</p>
				{/if}
			{/if}
			<!-- Pinned to the menu's bottom edge, so Apply stays in reach when the menu has to scroll. -->
			<div class="sticky -bottom-1.5 z-10 -mb-1.5 mt-1.5 flex shrink-0 items-center justify-between gap-2 border-t bg-popover pt-1.5 pr-2.5 pb-1.5">
				<Button type="button" variant="ghost" size="sm" class="h-7 px-2 text-xs" onclick={resetAll}>Reset</Button>
				<Button type="button" size="sm" class="h-7 px-2 text-xs" onclick={applyChecklist}>Apply</Button>
			</div>
		{/if}

		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="absolute right-0 bottom-0 flex size-3.5 cursor-nwse-resize touch-none items-end justify-end p-0.5 text-muted-foreground/60 hover:text-foreground"
			title="Tarik untuk ubah ukuran · klik ganda untuk kembali ke semula"
			onpointerdown={onGripDown}
			onpointermove={onGripMove}
			onpointerup={onGripUp}
			onpointercancel={onGripUp}
			ondblclick={() => {
				menuSize.w = DEFAULT_SIZE.w;
				menuSize.h = DEFAULT_SIZE.h;
				saveMenuSize();
			}}
		>
			<svg viewBox="0 0 10 10" class="size-2.5" aria-hidden="true">
				<path d="M9 3 3 9M9 6 6 9" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" fill="none" />
			</svg>
		</div>
	</DropdownMenu.Content>
</DropdownMenu.Root>
