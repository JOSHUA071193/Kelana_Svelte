<script lang="ts">
	/**
	 * Matches the search control every other grid in the app uses (`data-table.svelte`): a
	 * plain icon button that expands into a real search box on click, rather than a text
	 * input that's always sitting there. Shared by the three detail tabs on a customer
	 * (Control Produk, Special Price, Market Price List) so they read as one family instead
	 * of each having grown its own slightly different search box.
	 */
	import { Input } from '$lib/components/ui/input';
	import { Button } from '$lib/components/ui/button';
	import SearchIcon from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import { tick, untrack } from 'svelte';

	let {
		value,
		onSearch,
		placeholder = 'Cari...'
	}: {
		value: string;
		onSearch: (value: string) => void;
		placeholder?: string;
	} = $props();

	// Seeded once from whatever the caller already had (matches a page reload landing on an
	// active search) — not meant to track `value` afterward, so read outside reactivity.
	let open = $state(untrack(() => !!value));
	let inputEl: HTMLInputElement | null = $state(null);

	// A search the grid takes back after mounting (`$lib/grid-state`) opens the box too, or it
	// would narrow the rows with nothing on screen saying so.
	$effect(() => {
		if (value) untrack(() => (open = true));
	});

	function openSearch() {
		open = true;
		tick().then(() => inputEl?.focus());
	}

	function collapseIfEmpty() {
		if (!value) open = false;
	}

	function clear() {
		onSearch('');
		open = false;
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			clear();
			inputEl?.blur();
		}
	}
</script>

{#if open}
	<!-- order-last: on a phone the open box takes its own row under the toolbar buttons. -->
	<div class="relative order-last w-full sm:order-none sm:w-64">
		<SearchIcon
			class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
		/>
		<Input
			bind:ref={inputEl}
			{value}
			oninput={(e) => onSearch(e.currentTarget.value)}
			onblur={collapseIfEmpty}
			onkeydown={onKeydown}
			{placeholder}
			class="h-8 pr-8 pl-8"
		/>
		{#if value}
			<button
				type="button"
				class="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
				onclick={clear}
				title="Hapus pencarian"
			>
				<X class="size-3.5" />
			</button>
		{/if}
	</div>
{:else}
	<Button
		type="button"
		variant="outline"
		size="icon"
		class="size-8"
		onclick={openSearch}
		title="Cari"
	>
		<SearchIcon class="size-3.5" />
	</Button>
{/if}
