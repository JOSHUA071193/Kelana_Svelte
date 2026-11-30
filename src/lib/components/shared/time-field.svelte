<script lang="ts">
	/**
	 * A 24-hour time field: type `07` then `30`, or pick from the clock button.
	 *
	 * Hour and minute are two independent 2-digit boxes rather than one "HH:MM" text field.
	 * A single text field has to re-derive both halves from its whole string on every
	 * keystroke, which cannot tell a digit that belongs to the hour from one that belongs to
	 * the minute once a partial edit (double-click just the hour, type over it) leaves the
	 * rest of the string in place — the result mixes them up until the whole field is
	 * retyped. Separate boxes mean double-clicking one and typing only ever touches that one.
	 *
	 * The picker offers minutes in 5-minute steps: delivery windows only ever use quarters, but a
	 * received hour (Terima SJ) is whatever the clock said. Typing any minute still works, and
	 * ↑/↓ in either box steps it by one.
	 */
	import Clock from '@lucide/svelte/icons/clock';
	import { anchorStyle, anchorTo, floatPanel, trackAnchor, type AnchorBox } from '$lib/anchored';

	let {
		value = $bindable(''),
		name,
		form,
		id,
		class: className = '',
		disabled = false
	}: {
		value?: string;
		name?: string;
		form?: string;
		id?: string;
		class?: string;
		disabled?: boolean;
	} = $props();

	const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
	const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
	const PANEL_WIDTH = 200;
	const PANEL_HEIGHT = 300;

	function splitValue(v: string): [string, string] {
		const [h, m] = v.split(':');
		return [h ?? '', m ?? ''];
	}

	let [initHour, initMinute] = splitValue(value);
	/** The boxes' own text while being edited; only digits, not yet clamped to a valid range. */
	let hourText = $state(initHour);
	let minuteText = $state(initMinute);
	// Plain, not $state: exists only to notice `value` changing from outside (a row reloaded
	// from the server) without the effect reacting to writes this component made itself.
	let lastValue = value;

	$effect(() => {
		if (value !== lastValue) {
			lastValue = value;
			[hourText, minuteText] = splitValue(value);
		}
	});

	function commit(hour: string, minute: string) {
		const h = Math.min(23, Number(hour || 0));
		const m = Math.min(59, Number(minute || 0));
		hourText = String(h).padStart(2, '0');
		minuteText = String(m).padStart(2, '0');
		value = `${hourText}:${minuteText}`;
		lastValue = value;
	}

	let hourEl = $state<HTMLInputElement | null>(null);
	let minuteEl = $state<HTMLInputElement | null>(null);

	function onHourInput(event: Event) {
		const el = event.currentTarget as HTMLInputElement;
		hourText = el.value.replace(/\D/g, '').slice(0, 2);
		if (hourText.length === 2) {
			// Two digits is as far as an hour goes — move on and let them keep typing straight
			// through into the minute, the way a native two-part control would.
			minuteEl?.focus();
			minuteEl?.select();
		}
	}

	function onMinuteInput(event: Event) {
		const el = event.currentTarget as HTMLInputElement;
		minuteText = el.value.replace(/\D/g, '').slice(0, 2);
	}

	/** ↑/↓ steps one box by one, wrapping round (23 → 00), like a native time input. */
	function stepKey(event: KeyboardEvent, part: 'hour' | 'minute') {
		const delta = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0;
		if (!delta) return false;
		event.preventDefault();
		if (part === 'hour') {
			const h = (Number(hourText || 0) + delta + 24) % 24;
			commit(String(h), minuteText);
		} else {
			const m = (Number(minuteText || 0) + delta + 60) % 60;
			commit(hourText, String(m));
		}
		(event.currentTarget as HTMLInputElement).select();
		return true;
	}

	function onHourKeydown(event: KeyboardEvent) {
		stepKey(event, 'hour');
	}

	/** Backspacing out of an empty minute box goes back to fix the hour, cursor-in-a-PIN style. */
	function onMinuteKeydown(event: KeyboardEvent) {
		if (stepKey(event, 'minute')) return;
		if (event.key === 'Backspace' && minuteText === '') {
			event.preventDefault();
			hourEl?.focus();
			hourEl?.select();
		}
	}

	function onGroupBlur(event: FocusEvent) {
		// Only once focus leaves both boxes — moving from hour to minute is not "done yet".
		const next = event.relatedTarget as Node | null;
		if (hourEl?.contains(next) || minuteEl?.contains(next)) return;
		// No hour typed is no time at all: passing through the field (a click, a Tab) used to leave
		// 00:00 behind, which a form then saved as a real hour.
		if (hourText === '') {
			minuteText = '';
			value = '';
			lastValue = value;
			return;
		}
		commit(hourText, minuteText);
	}

	// --- picker -------------------------------------------------------------------------

	let open = $state(false);
	let anchorEl = $state<HTMLElement | null>(null);
	let panelEl = $state<HTMLElement | null>(null);
	let box = $state<AnchorBox>({ top: 0, left: 0, width: PANEL_WIDTH, above: false });

	// A fixed size of its own rather than the field's width — a wide field made a wide, sparse panel.
	let panelStyle = $derived(
		anchorStyle({ ...box, width: PANEL_WIDTH }, PANEL_HEIGHT) + `height:${PANEL_HEIGHT}px;`
	);

	$effect(() => {
		if (!open || !anchorEl) return;
		const place = () => {
			if (anchorEl) box = anchorTo(anchorEl, PANEL_WIDTH, PANEL_HEIGHT);
		};
		place();
		return trackAnchor(place);
	});

	let hourListEl = $state<HTMLElement | null>(null);
	let minuteListEl = $state<HTMLElement | null>(null);

	/** Brings the chosen hour/minute to the middle of its column — scrolling the list only, never the page. */
	function centerSelected(list: HTMLElement | null) {
		const item = list?.querySelector<HTMLElement>('[data-selected]');
		if (list && item) list.scrollTop = item.offsetTop - list.clientHeight / 2 + item.offsetHeight / 2;
	}

	$effect(() => {
		if (!open) return;
		// Read so the effect re-runs when a pick or "Sekarang" moves the selection.
		void hourText;
		void minuteText;
		centerSelected(hourListEl);
		centerSelected(minuteListEl);
	});

	function pickHour(h: string) {
		commit(h, minuteText || '00');
	}

	/** The minute is the last choice, so it closes the panel; picking the hour leaves it open for that. */
	function pickMinute(m: string) {
		commit(hourText || '00', m);
		open = false;
	}

	function pickNow() {
		const now = new Date();
		commit(String(now.getHours()), String(now.getMinutes()));
		open = false;
	}

	function clear() {
		hourText = '';
		minuteText = '';
		value = '';
		lastValue = value;
		open = false;
	}

	function onWindowPointerDown(event: MouseEvent) {
		if (!open) return;
		const target = event.target as Node;
		if (anchorEl?.contains(target) || panelEl?.contains(target)) return;
		open = false;
	}
</script>

<svelte:window
	onmousedown={onWindowPointerDown}
	onkeydown={(e) => e.key === 'Escape' && (open = false)}
/>

{#if name}
	<input type="hidden" {name} {form} {value} />
{/if}

<div
	class="relative flex h-9 w-full items-center gap-1 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-within:ring-2 focus-within:ring-ring/50 {className}"
	bind:this={anchorEl}
	onfocusout={onGroupBlur}
>
	<input
		bind:this={hourEl}
		{id}
		{disabled}
		value={hourText}
		placeholder="HH"
		inputmode="numeric"
		maxlength={2}
		class="w-6 bg-transparent text-center outline-none disabled:pointer-events-none disabled:opacity-50"
		oninput={onHourInput}
		onkeydown={onHourKeydown}
		onfocus={(e) => e.currentTarget.select()}
	/>
	<span class="text-muted-foreground">:</span>
	<input
		bind:this={minuteEl}
		{disabled}
		value={minuteText}
		placeholder="MM"
		inputmode="numeric"
		maxlength={2}
		class="w-6 bg-transparent text-center outline-none disabled:pointer-events-none disabled:opacity-50"
		oninput={onMinuteInput}
		onkeydown={onMinuteKeydown}
		onfocus={(e) => e.currentTarget.select()}
	/>
	<button
		type="button"
		{disabled}
		class="ml-auto rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
		title="Pilih jam"
		onclick={() => !disabled && (open = !open)}
	>
		<Clock class="size-4" />
	</button>
</div>

{#if open}
	<div
		bind:this={panelEl}
		use:floatPanel
		class="z-[60] flex flex-col rounded-lg border bg-popover p-2 text-popover-foreground shadow-lg"
		style={panelStyle}
	>
		<div class="flex items-baseline justify-center gap-0.5 pb-2 text-2xl font-semibold tabular-nums">
			<span class={hourText ? '' : 'text-muted-foreground/40'}>{hourText || '--'}</span>
			<span class="text-muted-foreground">:</span>
			<span class={minuteText ? '' : 'text-muted-foreground/40'}>{minuteText || '--'}</span>
		</div>

		<div class="grid min-h-0 flex-1 grid-cols-2 gap-1 border-t pt-2">
			<div class="flex min-h-0 flex-col">
				<span class="pb-1 text-center text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Jam</span>
				<div bind:this={hourListEl} class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
					{@render items(HOURS, hourText, pickHour)}
				</div>
			</div>
			<div class="flex min-h-0 flex-col">
				<span class="pb-1 text-center text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Menit</span>
				<div bind:this={minuteListEl} class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
					{@render items(MINUTES, minuteText, pickMinute)}
				</div>
			</div>
		</div>

		<div class="flex justify-between gap-2 border-t pt-2 mt-2">
			<button type="button" class="rounded px-2 py-1 text-xs text-muted-foreground hover:bg-muted" onclick={clear}>
				Kosongkan
			</button>
			<button type="button" class="rounded px-2 py-1 text-xs font-medium hover:bg-muted" onclick={pickNow}>
				Sekarang
			</button>
		</div>
	</div>
{/if}

{#snippet items(list: string[], current: string, pick: (v: string) => void)}
	<div class="grid gap-0.5 pr-1">
		{#each list as item (item)}
			<button
				type="button"
				data-selected={item === current ? '' : undefined}
				class="h-8 rounded-md text-sm tabular-nums transition-colors
				       {item === current ? 'bg-primary font-medium text-primary-foreground' : 'hover:bg-accent hover:text-accent-foreground'}"
				onclick={() => pick(item)}
			>
				{item}
			</button>
		{/each}
	</div>
{/snippet}
