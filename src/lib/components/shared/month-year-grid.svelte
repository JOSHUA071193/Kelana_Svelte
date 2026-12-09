<script lang="ts">
	/**
	 * The month / year chooser a calendar swaps in when its "Desember 2026" title is clicked:
	 * twelve months of the shown year, and — after clicking the year — twelve years, so a far
	 * month is two clicks away instead of one click per month.
	 */
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';

	let {
		year,
		month,
		selected = '',
		onPick
	}: {
		/** The year and month (0–11) the calendar was showing. */
		year: number;
		month: number;
		/** The chosen date (ISO), to mark its month and year. */
		selected?: string;
		onPick: (year: number, month: number) => void;
	} = $props();

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

	// Seeded once from the props: this grid only lives while the chooser is open.
	// svelte-ignore state_referenced_locally
	let shownYear = $state(year);
	let mode = $state<'month' | 'year'>('month');
	/** First year of the twelve shown in year mode. */
	let pageStart = $derived(Math.floor(shownYear / 12) * 12);

	const now = new Date();
	const selYear = $derived(Number(selected.slice(0, 4)) || null);
	const selMonth = $derived(selected ? Number(selected.slice(5, 7)) - 1 : null);

	function step(by: number) {
		shownYear += mode === 'month' ? by : by * 12;
	}

	const cell =
		'h-12 rounded text-sm tabular-nums hover:bg-accent hover:text-accent-foreground';
	const active = 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground';
	const current = 'ring-1 ring-primary/50';
</script>

<div class="flex items-center justify-between gap-1 px-1 pb-2">
	<button
		type="button"
		class="rounded p-1 hover:bg-muted"
		title={mode === 'month' ? 'Tahun sebelumnya' : '12 tahun sebelumnya'}
		onclick={() => step(-1)}
	>
		<ChevronLeft class="size-4" />
	</button>
	{#if mode === 'month'}
		<button
			type="button"
			class="rounded px-2 py-0.5 text-sm font-medium tabular-nums hover:bg-muted"
			title="Pilih tahun"
			onclick={() => (mode = 'year')}
		>
			{shownYear}
		</button>
	{:else}
		<span class="text-sm font-medium tabular-nums">{pageStart} – {pageStart + 11}</span>
	{/if}
	<button
		type="button"
		class="rounded p-1 hover:bg-muted"
		title={mode === 'month' ? 'Tahun berikutnya' : '12 tahun berikutnya'}
		onclick={() => step(1)}
	>
		<ChevronRight class="size-4" />
	</button>
</div>

<div class="grid grid-cols-3 gap-1">
	{#if mode === 'month'}
		{#each MONTHS as name, m (name)}
			{@const isSel = shownYear === selYear && m === selMonth}
			<button
				type="button"
				class="{cell} {isSel ? active : ''} {!isSel && shownYear === year && m === month ? 'bg-muted' : ''}
				       {!isSel && shownYear === now.getFullYear() && m === now.getMonth() ? current : ''}"
				onclick={() => onPick(shownYear, m)}
			>
				{name}
			</button>
		{/each}
	{:else}
		{#each Array.from({ length: 12 }, (_, i) => pageStart + i) as y (y)}
			{@const isSel = y === selYear}
			<button
				type="button"
				class="{cell} {isSel ? active : ''} {!isSel && y === shownYear ? 'bg-muted' : ''}
				       {!isSel && y === now.getFullYear() ? current : ''}"
				onclick={() => {
					shownYear = y;
					mode = 'month';
				}}
			>
				{y}
			</button>
		{/each}
	{/if}
</div>
