<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ChevronsLeft from '@lucide/svelte/icons/chevrons-left';
	import ChevronsRight from '@lucide/svelte/icons/chevrons-right';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';

	/** Pager for the customer's product tabs, which page against their own endpoints. */
	let {
		page,
		pageSize,
		total,
		totalPages,
		loading = false,
		onPage
	}: {
		page: number;
		pageSize: number;
		total: number;
		totalPages: number;
		loading?: boolean;
		onPage: (page: number) => void;
	} = $props();

	let from = $derived(total === 0 ? 0 : (page - 1) * pageSize + 1);
	let to = $derived(Math.min(page * pageSize, total));
</script>

<div class="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
	<span class="flex items-center gap-2">
		{#if loading}
			<LoaderCircle class="size-3.5 animate-spin" />
		{/if}
		Menampilkan {from}-{to} dari {total} data
	</span>
	<div class="flex items-center gap-1">
		<span class="mr-2">Hal {page} / {totalPages}</span>
		<Button
			variant="outline"
			size="icon"
			class="size-8"
			disabled={page <= 1 || loading}
			onclick={() => onPage(1)}
			title="Halaman pertama"
		>
			<ChevronsLeft class="size-4" />
		</Button>
		<Button
			variant="outline"
			size="icon"
			class="size-8"
			disabled={page <= 1 || loading}
			onclick={() => onPage(page - 1)}
			title="Sebelumnya"
		>
			<ChevronLeft class="size-4" />
		</Button>
		<Button
			variant="outline"
			size="icon"
			class="size-8"
			disabled={page >= totalPages || loading}
			onclick={() => onPage(page + 1)}
			title="Berikutnya"
		>
			<ChevronRight class="size-4" />
		</Button>
		<Button
			variant="outline"
			size="icon"
			class="size-8"
			disabled={page >= totalPages || loading}
			onclick={() => onPage(totalPages)}
			title="Halaman terakhir"
		>
			<ChevronsRight class="size-4" />
		</Button>
	</div>
</div>
