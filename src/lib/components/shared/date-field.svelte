<script lang="ts">
	/**
	 * The one date input for the whole app: typed and read as DD-MM-YYYY (shown as 13-Mar-2026
	 * once left), with a calendar picker, posting ISO through a hidden input.
	 *
	 * `<input type="date">` would give the picker for free but renders in the browser's UI
	 * language — an English Chrome shows 02/20/2025 — which contradicts the format used
	 * everywhere else here. So the calendar is drawn in this component.
	 *
	 * Typing is guarded as it happens (`$lib/date-mask`): no day past 31 or month past 12, no
	 * 31st of April, no year outside the range; "1/3/26" and a pasted "2026-03-01" both work.
	 * A date that still doesn't exist when the field is left (29-02-2025) is not silently
	 * reverted: the text stays, marked red with a message, `value` keeps its last good date, and
	 * the field reports itself invalid so a form won't submit past it. Esc puts it back.
	 * ↑/↓ move a day, "t" is today.
	 */
	import { Input } from '$lib/components/ui/input';
	import { toast } from '$lib/components/ui/sonner';
	import CalendarIcon from '@lucide/svelte/icons/calendar';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ChevronsLeft from '@lucide/svelte/icons/chevrons-left';
	import ChevronsRight from '@lucide/svelte/icons/chevrons-right';
	import { isoToDigits, isoToDisplay, todayIso as localToday } from '$lib/field-format';
	import { completeDate, maskDateTyping, shiftIsoDate, type DateRange } from '$lib/date-mask';
	import { anchorStyle, anchorTo, floatPanel, trackAnchor, type AnchorBox } from '$lib/anchored';
	import MonthYearGrid from './month-year-grid.svelte';

	let {
		value = $bindable(''),
		name,
		form,
		id,
		placeholder = 'DD-MM-YYYY',
		class: className = '',
		disabled = false,
		required = false,
		minYear = 1900,
		maxYear = 2099,
		onCommit,
		onkeydown: onKeydownProp,
		...dataAttrs
	}: {
		value?: string;
		name?: string;
		/** Id of a form elsewhere in the document, for rows that cannot nest a <form>. */
		form?: string;
		id?: string;
		placeholder?: string;
		class?: string;
		disabled?: boolean;
		/** Blocks a form submit while empty, like a native required input. */
		required?: boolean;
		minYear?: number;
		maxYear?: number;
		/**
		 * Called when the date changes: when the field is left, a day is picked, or — with
		 * `typing: true` — as soon as a complete, real date has been typed, before leaving.
		 */
		onCommit?: (iso: string, info: { typing: boolean }) => void;
		/** Runs after the field's own keys (Enter completes the date first), e.g. to move to another cell. */
		onkeydown?: (event: KeyboardEvent) => void;
		/** Extra attributes for the input, e.g. `data-nav-col` for grid navigation. */
		[attr: `data-${string}`]: string | undefined;
	} = $props();

	const range = $derived<DateRange>({ minYear, maxYear });
	let inputEl = $state<HTMLInputElement | null>(null);
	/** Why the text in the field isn't a date — empty when it is. */
	let invalid = $state('');

	const MONTH_NAMES = [
		'Januari',
		'Februari',
		'Maret',
		'April',
		'Mei',
		'Juni',
		'Juli',
		'Agustus',
		'September',
		'Oktober',
		'November',
		'Desember'
	];
	const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
	const PANEL_WIDTH = 280;
	const PANEL_HEIGHT = 340;

	let text = $state(isoToDisplay(value));
	// Plain, not $state: it exists only to notice a value set from outside (a row reloaded
	// from the server) without the effect reacting to its own write.
	let lastValue = value;

	$effect(() => {
		if (value !== lastValue) {
			lastValue = value;
			text = isoToDisplay(value);
			setInvalid('');
		}
	});

	function setInvalid(message: string) {
		invalid = message;
		// Native constraint validation: a form won't submit while this field holds a non-date.
		inputEl?.setCustomValidity(message);
	}

	function commit(iso: string, typing = false) {
		const before = value;
		value = iso;
		lastValue = iso;
		// While typing, the digits stay as they are; the month name appears once the field is left.
		if (!typing) text = isoToDisplay(iso);
		setInvalid('');
		if (iso !== before) onCommit?.(iso, { typing });
	}

	function onFocus(event: Event) {
		// Captured now, not inside the callback: `currentTarget` is only set while the event is
		// being dispatched and reads back as null once the handler has returned.
		const el = event.currentTarget as HTMLInputElement;
		// A rejected entry stays as typed, so it can be corrected rather than retyped.
		if (!invalid) text = isoToDigits(value);
		requestAnimationFrame(() => el.select());
	}

	function onInput(event: Event) {
		const el = event.currentTarget as HTMLInputElement;
		const forward = (event as InputEvent).inputType?.startsWith('insert') ?? true;
		text = maskDateTyping(el.value, forward, range);
		// Svelte skips the write when `text` didn't change (a refused digit), so set it here.
		el.value = text;
		if (invalid) setInvalid('');
		requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length));

		// A full DD-MM-YYYY that is a real date is kept straight away — no need to leave the field.
		if (/^\d{2}-\d{2}-\d{4}$/.test(text)) {
			const result = completeDate(text, range);
			if ('iso' in result && result.iso) commit(result.iso, true);
		}
	}

	function onBlur(event: FocusEvent) {
		// Focus moving to the calendar button or into the calendar isn't leaving the field: the
		// pick commits a date itself, and a half-typed entry shouldn't raise an error on the way.
		const next = event.relatedTarget as Node | null;
		if (next && (anchorEl?.contains(next) || panelEl?.contains(next))) return;
		const result = completeDate(text, range);
		if ('iso' in result) {
			commit(result.iso);
			return;
		}
		setInvalid(result.error);
		toast.error(result.error);
	}

	/** The date the keyboard shortcuts start from: what's typed if it's a date, else the value, else today. */
	function baseDate(): string {
		const typed = completeDate(text, range);
		return ('iso' in typed && typed.iso) || value || localToday();
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		if (event.key === 'Enter') {
			// Enter settles the date like leaving would; a caller can then move on (onkeydown).
			const result = completeDate(text, range);
			if ('iso' in result) commit(result.iso);
			else {
				event.preventDefault();
				setInvalid(result.error);
				toast.error(result.error);
				return;
			}
			onKeydownProp?.(event);
			return;
		}
		if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
			event.preventDefault();
			text = isoToDigits(shiftIsoDate(baseDate(), event.key === 'ArrowUp' ? 1 : -1));
			setInvalid('');
		} else if (event.key === 't' || event.key === 'T') {
			event.preventDefault();
			text = isoToDigits(localToday());
			setInvalid('');
		} else if (event.key === 'Escape' && (invalid || text !== isoToDigits(value))) {
			event.preventDefault();
			event.stopPropagation();
			text = isoToDigits(value);
			setInvalid('');
		}
	}

	// --- calendar ---------------------------------------------------------------------

	let open = $state(false);
	let anchorEl = $state<HTMLElement | null>(null);
	let box = $state<AnchorBox>({ top: 0, left: 0, width: PANEL_WIDTH, above: false });
	let viewYear = $state(new Date().getFullYear());
	let viewMonth = $state(new Date().getMonth());
	/** The title was clicked: months (and years) replace the day grid until one is picked. */
	let choosingMonth = $state(false);

	let panelStyle = $derived(anchorStyle(box, PANEL_HEIGHT));

	$effect(() => {
		if (!open || !anchorEl) return;
		const place = () => {
			if (anchorEl) box = anchorTo(anchorEl, PANEL_WIDTH, PANEL_HEIGHT);
		};
		place();
		return trackAnchor(place);
	});

	function toggle() {
		if (disabled) return;
		if (!open) {
			// Open on the month being edited, or on today when the field is empty.
			const [y, m] = value.split('-');
			const now = new Date();
			viewYear = Number(y) || now.getFullYear();
			viewMonth = (Number(m) || now.getMonth() + 1) - 1;
			choosingMonth = false;
		}
		open = !open;
	}

	function shiftMonth(by: number) {
		const m = viewMonth + by;
		viewYear += Math.floor(m / 12);
		viewMonth = ((m % 12) + 12) % 12;
	}

	function iso(y: number, m: number, d: number): string {
		return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
	}

	/** Six weeks of cells, so the grid keeps one height whatever month is shown. */
	let cells = $derived.by(() => {
		const first = new Date(viewYear, viewMonth, 1);
		const start = new Date(viewYear, viewMonth, 1 - first.getDay());
		return Array.from({ length: 42 }, (_, i) => {
			const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
			return {
				day: d.getDate(),
				iso: iso(d.getFullYear(), d.getMonth(), d.getDate()),
				outside: d.getMonth() !== viewMonth
			};
		});
	});

	const todayIso = iso(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());

	function pick(dayIso: string) {
		commit(dayIso);
		open = false;
	}

	function onWindowPointerDown(event: MouseEvent) {
		if (!open) return;
		const target = event.target as Node;
		if (anchorEl?.contains(target) || panelEl?.contains(target)) return;
		open = false;
	}

	let panelEl = $state<HTMLElement | null>(null);
</script>

<svelte:window
	onmousedown={onWindowPointerDown}
	onkeydown={(e) => e.key === 'Escape' && (open = false)}
/>

{#if name}
	<input type="hidden" {name} {form} {value} />
{/if}

<div class="relative" bind:this={anchorEl}>
	<Input
		bind:ref={inputEl}
		{id}
		{disabled}
		{required}
		value={text}
		{placeholder}
		inputmode="numeric"
		autocomplete="off"
		class="pr-9 {className}"
		aria-invalid={invalid ? 'true' : undefined}
		title={invalid || undefined}
		oninput={onInput}
		onfocus={onFocus}
		onblur={onBlur}
		onkeydown={onKeydown}
		{...dataAttrs}
	/>
	<button
		type="button"
		{disabled}
		class="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
		title="Pilih tanggal"
		onclick={toggle}
	>
		<CalendarIcon class="size-4" />
	</button>
</div>

{#if open}
	<div
		bind:this={panelEl}
		use:floatPanel
		class="z-[60] rounded-md border bg-popover p-2 shadow-md"
		style={panelStyle}
	>
		{#if choosingMonth}
			<MonthYearGrid
				year={viewYear}
				month={viewMonth}
				selected={value}
				onPick={(y, m) => {
					viewYear = y;
					viewMonth = m;
					choosingMonth = false;
				}}
			/>
		{:else}
		<div class="flex items-center justify-between gap-1 px-1 pb-2">
			<div class="flex gap-0.5">
				<button
					type="button"
					class="rounded p-1 hover:bg-muted"
					title="Tahun sebelumnya"
					onclick={() => (viewYear -= 1)}
				>
					<ChevronsLeft class="size-4" />
				</button>
				<button
					type="button"
					class="rounded p-1 hover:bg-muted"
					title="Bulan sebelumnya"
					onclick={() => shiftMonth(-1)}
				>
					<ChevronLeft class="size-4" />
				</button>
			</div>
			<button
				type="button"
				class="rounded px-2 py-0.5 text-sm font-medium hover:bg-muted"
				title="Pilih bulan & tahun"
				onclick={() => (choosingMonth = true)}
			>
				{MONTH_NAMES[viewMonth]} {viewYear}
			</button>
			<div class="flex gap-0.5">
				<button
					type="button"
					class="rounded p-1 hover:bg-muted"
					title="Bulan berikutnya"
					onclick={() => shiftMonth(1)}
				>
					<ChevronRight class="size-4" />
				</button>
				<button
					type="button"
					class="rounded p-1 hover:bg-muted"
					title="Tahun berikutnya"
					onclick={() => (viewYear += 1)}
				>
					<ChevronsRight class="size-4" />
				</button>
			</div>
		</div>

		<div class="grid grid-cols-7 gap-0.5 text-center">
			{#each DAY_NAMES as dayName (dayName)}
				<span class="py-1 text-[11px] text-muted-foreground">{dayName}</span>
			{/each}
			{#each cells as cell (cell.iso)}
				<button
					type="button"
					class="rounded py-1 text-sm hover:bg-accent hover:text-accent-foreground
					       {cell.outside ? 'text-muted-foreground/50' : ''}
					       {cell.iso === value ? 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground' : ''}
					       {cell.iso === todayIso && cell.iso !== value ? 'ring-1 ring-primary/50' : ''}"
					onclick={() => pick(cell.iso)}
				>
					{cell.day}
				</button>
			{/each}
		</div>
		{/if}

		<div class="flex justify-between gap-2 pt-2">
			<button
				type="button"
				class="rounded px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
				onclick={() => {
					commit('');
					open = false;
				}}
			>
				Kosongkan
			</button>
			<button
				type="button"
				class="rounded px-2 py-1 text-xs font-medium hover:bg-muted"
				onclick={() => pick(todayIso)}
			>
				Hari ini
			</button>
		</div>
	</div>
{/if}
