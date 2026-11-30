<script lang="ts">
	import { Input } from '$lib/components/ui/input';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';
	import { floatPanel } from '$lib/anchored';

	/**
	 * Type-to-search picker, in two modes:
	 *
	 * - `options` — a list already loaded with the page (channel, price type, market,
	 *   salesman: 57–83 rows each). Filtered in the browser; focusing with an empty box
	 *   shows everything, so it still behaves like an ordinary dropdown.
	 * - `endpoint` — lookups far too large to ship (postal codes at 81k rows, head-office
	 *   customers at 13.5k). Queried as the user types, and once on focus so that clicking
	 *   opens a list too: from the caller's side both modes behave like a dropdown.
	 *
	 * Either way the whole chosen record goes back to the caller, so one pick can fill
	 * several fields — a postal code also supplies the city.
	 */

	type LookupItem = {
		label: string;
		[key: string]: unknown;
	};

	let {
		id,
		endpoint,
		options,
		display = $bindable(''),
		placeholder = 'Ketik untuk mencari...',
		disabled = false,
		required = false,
		displayValue,
		onSelect,
		onClear
	}: {
		id?: string;
		endpoint?: string;
		options?: LookupItem[];
		display?: string;
		placeholder?: string;
		disabled?: boolean;
		required?: boolean;
		/**
		 * What the field shows once an item is chosen; defaults to the label the list shows.
		 * A postal code is listed by its whole village/district/city path so it can be found
		 * by name, but the field itself should end up holding just the code.
		 */
		displayValue?: (item: LookupItem) => string;
		onSelect: (item: LookupItem) => void;
		onClear?: () => void;
	} = $props();

	const isLocal = !!options;

	let results = $state<LookupItem[]>([]);
	let open = $state(false);
	let loading = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	// Only the newest response may paint: a slow early request must not overwrite a fast later one.
	let seq = 0;

	// What the field falls back to when the user types something and wanders off without
	// picking anything — otherwise the box would show text that matches no actual selection.
	let committed = $state(display);
	let inputEl = $state<HTMLInputElement | null>(null);

	/**
	 * The list is positioned `fixed` against the input's own rectangle rather than absolutely
	 * inside it. Inside the delivery-address table the surrounding `overflow-x-auto` wrapper
	 * would otherwise clip it, and the suggestions came out cut off.
	 */
	let box = $state({ top: 0, left: 0, width: 0, above: false, bottom: 0 });
	const MAX_LIST_HEIGHT = 256;
	/** A postal code reads as a whole village/district/city path, far wider than its column. */
	const MIN_LIST_WIDTH = 320;

	function place() {
		if (!inputEl) return;
		const r = inputEl.getBoundingClientRect();
		const spaceBelow = window.innerHeight - r.bottom;
		const above = spaceBelow < MAX_LIST_HEIGHT && r.top > spaceBelow;
		// Never narrower than the field, never wider than the window, and nudged back inside
		// when widening would push it off the right edge.
		const width = Math.max(r.width, Math.min(MIN_LIST_WIDTH, window.innerWidth - 16));
		// The list lives on <body> (`floatPanel`), so it is placed against the viewport.
		const cb = { x: 0, y: 0, height: window.innerHeight };
		const top = (above ? r.top - 4 : r.bottom + 4) - cb.y;
		box = {
			top,
			left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) - cb.x,
			width,
			above,
			// Opening upwards is anchored by its bottom edge, measured from the same block.
			bottom: cb.height - top
		};
	}

	$effect(() => {
		if (!open) return;
		place();
		// Anything that moves the field moves the list with it — `true` catches scrolling in
		// the table wrapper and any other ancestor, not just the window.
		const onMove = () => place();
		window.addEventListener('scroll', onMove, true);
		window.addEventListener('resize', onMove);
		return () => {
			window.removeEventListener('scroll', onMove, true);
			window.removeEventListener('resize', onMove);
		};
	});

	let listStyle = $derived(
		`position:fixed;pointer-events:auto;left:${box.left}px;width:${box.width}px;max-height:${MAX_LIST_HEIGHT}px;` +
			(box.above ? `bottom:${box.bottom}px;` : `top:${box.top}px;`)
	);

	function localMatches(term: string): LookupItem[] {
		const q = term.trim().toLowerCase();
		const list = options ?? [];
		if (!q) return list.slice(0, 100);
		return list.filter((o) => o.label.toLowerCase().includes(q)).slice(0, 100);
	}

	async function searchRemote(term: string) {
		const mine = ++seq;
		loading = true;
		try {
			// The endpoint may carry its own query (`?exclude=<id>`).
			const sep = endpoint?.includes('?') ? '&' : '?';
			const res = await fetch(`${endpoint}${sep}q=${encodeURIComponent(term)}`);
			const data: unknown = await res.json();
			if (mine !== seq) return;
			// An error answer (no access, session over) is an object, not a list: show no results.
			results = Array.isArray(data) ? (data as LookupItem[]) : [];
			open = true;
		} catch {
			if (mine === seq) results = [];
		} finally {
			if (mine === seq) loading = false;
		}
	}

	function onInput(value: string) {
		display = value;
		if (isLocal) {
			results = localMatches(value);
			open = true;
			return;
		}
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => searchRemote(value), 250);
	}

	function onFocus() {
		if (disabled) return;
		// Text still equal to the current selection means nothing has been typed yet, so show
		// the whole list — filtering by the chosen label would offer only that one row back,
		// forcing the field to be emptied before anything else could be picked.
		if (display && display === committed) {
			inputEl?.select();
			if (isLocal) {
				results = options ?? [];
				open = true;
			} else {
				// Look the current value up again so the list opens on the area it belongs to.
				searchRemote(display);
			}
			return;
		}
		if (isLocal) {
			results = localMatches(display);
			open = true;
		} else {
			// An empty box asks for the first page rather than nothing, so clicking a remote
			// lookup behaves like clicking one of the small local dropdowns.
			searchRemote(display);
		}
	}

	function onBlur() {
		// The click on a result fires after blur, so give it a moment to land first.
		setTimeout(() => {
			open = false;
			if (display !== committed) display = committed;
		}, 150);
	}

	function choose(item: LookupItem) {
		const text = displayValue ? displayValue(item) : item.label;
		display = text;
		committed = text;
		open = false;
		results = [];
		onSelect(item);
	}

	function clear() {
		display = '';
		committed = '';
		results = [];
		open = false;
		onClear?.();
		// The (x) that was clicked goes away with the text; without this focus drops to the first field
		// of the form or dialog. The cursor stays here instead, ready for the next pick.
		inputEl?.focus();
	}
</script>

<div class="relative">
	<Input
		bind:ref={inputEl}
		{id}
		{placeholder}
		{disabled}
		{required}
		value={display}
		autocomplete="off"
		oninput={(e) => onInput(e.currentTarget.value)}
		onfocus={onFocus}
		onblur={onBlur}
		class="pr-8"
	/>
	{#if loading}
		<LoaderCircle
			class="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
		/>
	{:else if display && !disabled}
		<button
			type="button"
			class="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
			onclick={clear}
			title="Kosongkan"
		>
			<X class="size-3.5" />
		</button>
	{:else if isLocal && !disabled}
		<ChevronDown
			class="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
		/>
	{/if}

	{#if open && results.length > 0}
		<ul
			use:floatPanel
			class="z-[60] overflow-y-auto rounded-md border bg-popover p-1 shadow-md"
			style={listStyle}
		>
			<!-- Deliberately unkeyed. Keying on the label threw `each_key_duplicate` and killed
			     the whole dropdown whenever two rows read the same — five channels share the
			     alias "B2B Offline", and mKodePOS holds repeated village/district pairs. The
			     list is replaced wholesale on every search anyway, so a key buys nothing. -->
			{#each results as item}
				<li>
					<!-- whitespace-normal: inside the delivery table this list is still a DOM
					     descendant of a <td>, so it inherits that cell's nowrap. -->
					<button
						type="button"
						class="w-full rounded px-2 py-1.5 text-left text-sm break-words whitespace-normal hover:bg-accent hover:text-accent-foreground"
						onclick={() => choose(item)}
					>
						{item.label}
					</button>
				</li>
			{/each}
		</ul>
	{:else if open && !loading}
		<div
			use:floatPanel
			class="z-[60] rounded-md border bg-popover p-3 text-sm text-muted-foreground shadow-md"
			style={listStyle}
		>
			Tidak ada hasil.
		</div>
	{/if}
</div>
