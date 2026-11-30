<script lang="ts">
	import { onMount, tick } from 'svelte';

	/**
	 * Shows the app's own tooltip for every element that has a `title` attribute, instead of the
	 * browser's plain bubble. One listener on the document covers the whole app, so existing
	 * `title="…"` markup (and any written later) needs no change: on hover the text moves from `title`
	 * to `data-tip` (so the browser never draws its own) and is shown here after a short delay. Text
	 * cut off by `truncate` gets its whole text as a tip the same way, with no markup needed.
	 * Mouse and pen only; touch has no hover, so those titles are left alone. Elements with no
	 * visible text keep an `aria-label` made from the title, so screen readers lose nothing.
	 */
	const SHOW_DELAY = 350;
	/** Moving to a neighbour within this long of a tip closing shows the next one at once. */
	const WARM_MS = 400;

	let text = $state('');
	let left = $state(0);
	let top = $state(0);
	let shown = $state(false);
	let box = $state<HTMLDivElement>();

	let current: HTMLElement | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let closedAt = 0;

	function tipOf(el: HTMLElement): string {
		const title = el.getAttribute('title');
		if (title !== null) {
			el.removeAttribute('title');
			if (title.trim()) {
				el.setAttribute('data-tip', title);
				if (!el.hasAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', title);
			} else {
				el.removeAttribute('data-tip');
			}
		}
		return el.getAttribute('data-tip') ?? (clipped(el) ? (el.textContent?.trim() ?? '') : '');
	}

	/** A `truncate` text cut off with "…" — it shows its whole text as the tip. */
	const clipped = (el: HTMLElement) => el.classList.contains('truncate') && el.scrollWidth > el.clientWidth + 1;

	/** The browser's validation message in Indonesian, for the cases a form here can hit. */
	function invalidMessage(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
		const v = el.validity;
		if (v.valueMissing) {
			if (el instanceof HTMLSelectElement) return 'Pilih salah satu.';
			if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) return 'Centang pilihan ini.';
			return 'Wajib diisi.';
		}
		if (v.typeMismatch) return el instanceof HTMLInputElement && el.type === 'email' ? 'Format email tidak valid.' : 'Format tidak valid.';
		if (v.tooShort && !(el instanceof HTMLSelectElement)) return `Minimal ${el.minLength} karakter.`;
		if (v.tooLong && !(el instanceof HTMLSelectElement)) return `Maksimal ${el.maxLength} karakter.`;
		if (v.patternMismatch) return 'Format tidak sesuai.';
		return el.validationMessage || 'Isian tidak valid.';
	}

	function hide() {
		clearTimeout(timer);
		if (shown) closedAt = Date.now();
		current = null;
		// Removing a focused element fires `focusout` while Svelte is still tearing it down, and
		// changing state there is refused (state_unsafe_mutation) — so it waits for the microtask.
		queueMicrotask(() => (shown = false));
	}

	async function show(el: HTMLElement, value: string) {
		text = value;
		shown = false;
		await tick();
		if (current !== el || !box) return;
		const rect = el.getBoundingClientRect();
		const { width, height } = box.getBoundingClientRect();
		const below = rect.bottom + 8 + height <= window.innerHeight - 8;
		top = below ? rect.bottom + 8 : Math.max(8, rect.top - 8 - height);
		left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 8);
		shown = true;
	}

	function arm(el: HTMLElement, immediate = false) {
		if (el === current) return;
		hide();
		const value = tipOf(el);
		if (!value) return;
		current = el;
		const wait = immediate || Date.now() - closedAt < WARM_MS ? 0 : SHOW_DELAY;
		timer = setTimeout(() => void show(el, value), wait);
	}

	onMount(() => {
		const find = (target: EventTarget | null): HTMLElement | null => {
			if (!(target instanceof Element)) return null;
			const titled = target.closest('[title], [data-tip]') as HTMLElement | null;
			if (titled) return titled;
			const cut = target.closest('.truncate') as HTMLElement | null;
			return cut && clipped(cut) ? cut : null;
		};

		const over = (e: PointerEvent) => {
			if (e.pointerType === 'touch') return;
			const el = find(e.target);
			if (!el) return hide();
			arm(el);
		};
		// A disabled control may not get pointer events of its own in every browser, yet its title
		// (why it is disabled) is the most useful one — so the element under the pointer is checked too.
		const move = (e: PointerEvent) => {
			if (e.pointerType === 'touch' || (current && e.target instanceof Node && current.contains(e.target))) return;
			const el = find(document.elementFromPoint(e.clientX, e.clientY));
			if (el && el !== current) arm(el);
		};
		// The browser's own "Please fill out this field" bubble is replaced by a tip in the same style.
		// Every form gets `novalidate` so the browser never draws that bubble; a submit is checked
		// here instead and stopped at the first field that is not valid.
		const quiet = (form: HTMLFormElement) => {
			if (!form.noValidate) form.noValidate = true;
		};
		const quietAll = (root: ParentNode) => root.querySelectorAll('form').forEach(quiet);
		quietAll(document);
		const watchForms = new MutationObserver((records) => {
			for (const r of records) {
				for (const n of r.addedNodes) {
					if (n instanceof HTMLFormElement) quiet(n);
					else if (n instanceof Element) quietAll(n);
				}
			}
		});
		watchForms.observe(document.documentElement, { childList: true, subtree: true });

		const submit = (e: SubmitEvent) => {
			const form = e.target;
			if (!(form instanceof HTMLFormElement)) return;
			const bad = [...form.elements].find(
				(f): f is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
					(f instanceof HTMLInputElement || f instanceof HTMLSelectElement || f instanceof HTMLTextAreaElement) &&
					f.willValidate &&
					!f.validity.valid
			);
			if (!bad) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			bad.focus();
			hide();
			current = bad;
			void show(bad, invalidMessage(bad));
			clearTimeout(timer);
			timer = setTimeout(hide, 3500);
		};
		const out = (e: PointerEvent) => {
			if (current && !(e.relatedTarget instanceof Node && current.contains(e.relatedTarget))) hide();
		};
		const focus = (e: FocusEvent) => {
			const el = find(e.target);
			if (el && el.matches(':focus-visible')) arm(el, true);
		};

		// A tooltip whose element has gone from the page (a virtual list scrolled, a row removed) goes too.
		const watch = setInterval(() => {
			if (current && !current.isConnected) hide();
		}, 400);

		document.addEventListener('pointerover', over, true);
		document.addEventListener('pointermove', move, true);
		document.addEventListener('submit', submit, true);
		document.addEventListener('pointerout', out, true);
		document.addEventListener('focusin', focus, true);
		document.addEventListener('focusout', hide, true);
		document.addEventListener('pointerdown', hide, true);
		document.addEventListener('keydown', hide, true);
		document.addEventListener('scroll', hide, true);
		window.addEventListener('blur', hide);
		return () => {
			clearInterval(watch);
			document.removeEventListener('pointerover', over, true);
			document.removeEventListener('pointermove', move, true);
			watchForms.disconnect();
			document.removeEventListener('submit', submit, true);
			document.removeEventListener('pointerout', out, true);
			document.removeEventListener('focusin', focus, true);
			document.removeEventListener('focusout', hide, true);
			document.removeEventListener('pointerdown', hide, true);
			document.removeEventListener('keydown', hide, true);
			document.removeEventListener('scroll', hide, true);
			window.removeEventListener('blur', hide);
			clearTimeout(timer);
		};
	});
</script>

{#if text}
	<div
		bind:this={box}
		role="tooltip"
		class="bg-foreground text-background pointer-events-none fixed z-[200] w-max max-w-xs rounded-md px-2.5 py-1.5 text-xs leading-tight font-medium whitespace-pre-line shadow-md transition-opacity duration-100"
		class:opacity-0={!shown}
		style="left: {left}px; top: {top}px"
	>
		{text}
	</div>
{/if}
