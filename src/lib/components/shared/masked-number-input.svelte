<script lang="ts">
	/**
	 * The one numeric input for the whole app: every field that takes a number uses this, never a
	 * bare `<input type="number">`, so every figure is typed and read the same way — grouped as
	 * 1.250.000, decimals after a comma (0,25), and only the keys that can make a valid number get
	 * through at all.
	 *
	 * Bind to `value` (a number, or `null` when empty); the text shown is derived from it. With
	 * `name` it also posts the raw number through a hidden input, so a plain form action gets
	 * `1250000.5`, never the formatted text. Rules live in `$lib/number-mask`.
	 */
	import { tick, untrack } from 'svelte';
	import { Input } from '$lib/components/ui/input';
	import { cn } from '$lib/utils';
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { caretAfter, countMeaningful, formatMasked, readMasked, type MaskOptions } from '$lib/number-mask';

	let {
		value = $bindable(null),
		name,
		decimals = 0,
		maxIntegerDigits = 15,
		allowNegative = false,
		ref = $bindable(null),
		class: className,
		onkeydown,
		oninput,
		onblur,
		...restProps
	}: {
		/** The number — bind to this, not to the text in the field. `null` when empty. */
		value?: number | null;
		/** Also posts the raw number under this name, for a plain `<form method="POST">`. */
		name?: string;
		/** Digits allowed after the comma: 0 for whole numbers (qty, rupiah), 2 for quantities like 0,25. */
		decimals?: number;
		/** Digits allowed before it — match the SQL column the value is saved into. */
		maxIntegerDigits?: number;
		allowNegative?: boolean;
		ref?: HTMLInputElement | null;
		class?: string;
	} & Omit<HTMLInputAttributes, 'value' | 'type' | 'name' | 'class'> = $props();

	const options = $derived<MaskOptions>({ decimals, maxIntegerDigits, allowNegative });

	// Seeded once; the effect below keeps it in step with `value` from then on.
	let text = $state(untrack(() => formatMasked(value, options)));
	// The last value this field produced itself, so an outside change can be told from our own.
	let ownValue: number | null | undefined = value;

	$effect(() => {
		const incoming = value;
		if (incoming === ownValue) return;
		ownValue = incoming;
		text = formatMasked(incoming, options);
	});

	const NAVIGATION = new Set([
		'Backspace',
		'Delete',
		'Tab',
		'Escape',
		'Enter',
		'ArrowLeft',
		'ArrowRight',
		'ArrowUp',
		'ArrowDown',
		'Home',
		'End'
	]);

	function handleKeydown(e: KeyboardEvent & { currentTarget: EventTarget & HTMLInputElement }) {
		onkeydown?.(e);
		if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || NAVIGATION.has(e.key)) return;
		const el = e.currentTarget;

		if (/^\d$/.test(e.key)) return;

		// Either "," or "." (the numpad's decimal key) starts the decimals — once.
		if ((e.key === ',' || e.key === '.' || e.key === 'Decimal') && decimals > 0) {
			e.preventDefault();
			if (!el.value.includes(',')) {
				el.setRangeText(',', el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, 'end');
				el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ',' }));
			}
			return;
		}

		if (e.key === '-' && allowNegative && (el.selectionStart ?? 0) === 0 && !el.value.startsWith('-')) return;

		e.preventDefault();
	}

	async function handleInput(e: Event) {
		const el = e.currentTarget as HTMLInputElement;
		const ie = e as InputEvent;
		let raw = el.value;
		let caret = el.selectionStart ?? raw.length;

		// A "." or "," typed without a keydown we could intercept — phone keyboards, IMEs,
		// autocomplete, several characters inserted at once — is still the decimal mark, not a
		// stray grouping dot. Only the first counts; any further one is dropped.
		if (decimals > 0 && ie.inputType === 'insertText' && ie.data && /[.,]/.test(ie.data)) {
			const start = Math.max(0, caret - ie.data.length);
			const head = raw.slice(0, start);
			const tail = raw.slice(caret);
			let hasComma = (head + tail).includes(',');
			let inserted = '';
			for (const ch of ie.data) {
				if (ch !== '.' && ch !== ',') inserted += ch;
				else if (!hasComma) {
					inserted += ',';
					hasComma = true;
				}
			}
			raw = head + inserted + tail;
			caret = start + inserted.length;
		}

		const before = countMeaningful(raw.slice(0, caret));
		const pasted = ie.inputType === 'insertFromPaste';

		const next = readMasked(raw, options, pasted);
		ownValue = next.value;
		value = next.value;
		text = next.text;
		// Svelte skips the DOM write when `text` didn't change (e.g. a rejected key), so set it here.
		el.value = next.text;

		// After `value` is updated, so a listener (autosave) sees the new number.
		oninput?.(e as Event & { currentTarget: EventTarget & HTMLInputElement });

		await tick();
		const pos = pasted ? next.text.length : caretAfter(next.text, before);
		el.setSelectionRange(pos, pos);
	}

	function handleBlur(e: FocusEvent & { currentTarget: EventTarget & HTMLInputElement }) {
		// "12," or "-" left behind by typing reads back cleanly once the field is left.
		const clean = formatMasked(value, options);
		if (clean !== text) text = clean;
		onblur?.(e);
	}
</script>

{#if name}
	<input type="hidden" {name} value={value ?? ''} />
{/if}
<Input
	bind:ref
	type="text"
	inputmode={decimals > 0 ? 'decimal' : 'numeric'}
	autocomplete="off"
	value={text}
	oninput={handleInput}
	onkeydown={handleKeydown}
	onblur={handleBlur}
	class={cn('tabular-nums', className)}
	{...restProps}
/>
