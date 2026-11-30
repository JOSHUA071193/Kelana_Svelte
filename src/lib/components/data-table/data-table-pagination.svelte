<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import * as Select from '$lib/components/ui/select';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ChevronsLeft from '@lucide/svelte/icons/chevrons-left';
	import ChevronsRight from '@lucide/svelte/icons/chevrons-right';

	let {
		page,
		pageSize,
		total,
		totalPages,
		pageSizes = [10, 20, 50, 100],
		onPageChange,
		onPageSizeChange
	}: {
		page: number;
		pageSize: number;
		total: number;
		totalPages: number;
		/** The sizes the dropdown offers. A grid fixed to one size passes just that one. */
		pageSizes?: number[];
		onPageChange: (page: number) => void;
		onPageSizeChange: (pageSize: number) => void;
	} = $props();

	let PAGE_SIZE_OPTIONS = $derived(pageSizes.map(String));

	let rangeStart = $derived(total === 0 ? 0 : (page - 1) * pageSize + 1);
	let rangeEnd = $derived(Math.min(page * pageSize, total));
</script>

<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
	<p class="text-sm text-muted-foreground">
		Menampilkan <span class="font-medium text-foreground">{rangeStart}</span>-<span class="font-medium text-foreground">{rangeEnd}</span>
		dari <span class="font-medium text-foreground">{total}</span> data
	</p>

	<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
		<div class="flex items-center gap-2">
			<span class="hidden text-sm text-muted-foreground whitespace-nowrap sm:inline">Baris/halaman</span>
			<Select.Root
				type="single"
				value={String(pageSize)}
				onValueChange={(v) => v && onPageSizeChange(Number(v))}
			>
				<Select.Trigger class="w-[70px] h-8" title="Baris per halaman">
					{pageSize}
				</Select.Trigger>
				<Select.Content>
					{#each PAGE_SIZE_OPTIONS as size (size)}
						<Select.Item value={size} label={size} />
					{/each}
				</Select.Content>
			</Select.Root>
		</div>

		<div class="flex items-center gap-1">
			<Button variant="outline" size="icon" class="size-8" disabled={page <= 1} onclick={() => onPageChange(1)}>
				<ChevronsLeft class="size-4" />
			</Button>
			<Button variant="outline" size="icon" class="size-8" disabled={page <= 1} onclick={() => onPageChange(page - 1)}>
				<ChevronLeft class="size-4" />
			</Button>
			<span class="px-2 text-sm whitespace-nowrap">
				Hal <span class="font-medium">{page}</span> / {totalPages}
			</span>
			<Button
				variant="outline"
				size="icon"
				class="size-8"
				disabled={page >= totalPages}
				onclick={() => onPageChange(page + 1)}
			>
				<ChevronRight class="size-4" />
			</Button>
			<Button
				variant="outline"
				size="icon"
				class="size-8"
				disabled={page >= totalPages}
				onclick={() => onPageChange(totalPages)}
			>
				<ChevronsRight class="size-4" />
			</Button>
		</div>
	</div>
</div>
