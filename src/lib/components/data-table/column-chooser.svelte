<script lang="ts">
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { Button } from '$lib/components/ui/button';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import Columns3 from '@lucide/svelte/icons/columns-3';
	import type { DataTableColumn } from './types';

	let {
		columns,
		hidden,
		onToggle
	}: {
		columns: DataTableColumn[];
		hidden: Set<string>;
		onToggle: (key: string, visible: boolean) => void;
	} = $props();

	let choosable = $derived(columns.filter((c) => c.label && c.hideable !== false));
</script>

{#if choosable.length > 0}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} type="button" variant="outline" size="icon" class="size-8" title="Pilih kolom yang ditampilkan" aria-label="Pilih kolom yang ditampilkan">
					<Columns3 class="size-3.5" />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="w-52 p-2">
			<p class="px-1.5 pb-1.5 text-xs font-medium text-muted-foreground">Tampilkan kolom</p>
			<div class="flex max-h-72 flex-col gap-0.5 overflow-y-auto">
				{#each choosable as col (col.key)}
					<label class="flex cursor-pointer items-center gap-2 rounded-sm px-1.5 py-1 text-sm font-normal hover:bg-accent">
						<Checkbox
							checked={!hidden.has(col.key)}
							onCheckedChange={(checked) => onToggle(col.key, checked === true)}
						/>
						<span class="truncate">{col.label}</span>
					</label>
				{/each}
			</div>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/if}
