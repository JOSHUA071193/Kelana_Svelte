<script lang="ts" generics="T extends Record<string, string>">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Input } from '$lib/components/ui/input';
	import { Button } from '$lib/components/ui/button';
	import Search from '@lucide/svelte/icons/search';

	/**
	 * A lookup window — search box over a small table, click a row to pick it — like the old
	 * program's `(select) >` lookups. Opened on top of a form dialog; a separate dialog rather
	 * than an inline dropdown because form dialogs are CSS-transformed, which throws a
	 * `position: fixed` dropdown list off-screen.
	 *
	 * Meant for lists that arrive whole with the page (a few hundred rows); search runs here.
	 */
	let {
		open = $bindable(false),
		title,
		rows,
		columns,
		keyField,
		selectedKey = '',
		allowClear = true,
		onSelect
	}: {
		open?: boolean;
		title: string;
		rows: T[];
		columns: { key: keyof T & string; label: string; class?: string }[];
		/** Which field identifies a row (and is what `selectedKey` compares against). */
		keyField: keyof T & string;
		selectedKey?: string;
		/** Shows a "Kosongkan" button that picks nothing (`onSelect(null)`). */
		allowClear?: boolean;
		onSelect: (row: T | null) => void;
	} = $props();

	const MAX_ROWS = 300;

	let search = $state('');
	let searchEl = $state<HTMLInputElement | null>(null);

	$effect(() => {
		if (open) {
			search = '';
			setTimeout(() => searchEl?.focus(), 50);
		}
	});

	let filtered = $derived.by(() => {
		const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
		if (!words.length) return rows;
		return rows.filter((r) => {
			const hay = columns.map((c) => r[c.key] ?? '').join(' ').toLowerCase();
			return words.every((w) => hay.includes(w));
		});
	});

	function choose(row: T | null) {
		onSelect(row);
		open = false;
	}

	function onSearchKeydown(e: KeyboardEvent) {
		// Enter picks the top match — handy once the search has narrowed it to one row.
		if (e.key === 'Enter') {
			e.preventDefault();
			if (filtered.length > 0) choose(filtered[0]);
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="flex max-h-[85vh] flex-col gap-3 overflow-hidden sm:max-w-3xl">
		<Dialog.Header>
			<Dialog.Title>Pilih {title}</Dialog.Title>
			<Dialog.Description>
				Menampilkan {filtered.length.toLocaleString('id-ID')} dari {rows.length.toLocaleString('id-ID')} data.
			</Dialog.Description>
		</Dialog.Header>

		<div class="flex gap-2">
			<div class="relative flex-1">
				<Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
				<Input
					bind:ref={searchEl}
					bind:value={search}
					onkeydown={onSearchKeydown}
					placeholder="Ketik untuk mencari..."
					autocomplete="off"
					class="pl-8"
				/>
			</div>
			{#if allowClear}
				<Button type="button" variant="outline" onclick={() => choose(null)}>Kosongkan</Button>
			{/if}
		</div>

		<div class="min-h-0 flex-1 overflow-auto rounded-md border">
			<table class="w-full text-sm">
				<thead class="sticky top-0 z-10 bg-muted">
					<tr>
						{#each columns as col (col.key)}
							<th class="px-3 py-2 text-left font-medium text-muted-foreground {col.class ?? ''}">{col.label}</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each filtered.slice(0, MAX_ROWS) as row (row[keyField])}
						<tr
							class="cursor-pointer border-t hover:bg-accent {row[keyField] === selectedKey
								? 'bg-primary/10 font-medium'
								: ''}"
							onclick={() => choose(row)}
						>
							{#each columns as col (col.key)}
								<td class="px-3 py-2 {col.class ?? ''}">{row[col.key]}</td>
							{/each}
						</tr>
					{:else}
						<tr>
							<td colspan={columns.length} class="px-3 py-6 text-center text-muted-foreground">Tidak ada hasil.</td>
						</tr>
					{/each}
				</tbody>
			</table>
			{#if filtered.length > MAX_ROWS}
				<p class="border-t px-3 py-2 text-xs text-muted-foreground">
					{MAX_ROWS} baris pertama ditampilkan — ketik di kotak pencarian untuk mempersempit.
				</p>
			{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>
