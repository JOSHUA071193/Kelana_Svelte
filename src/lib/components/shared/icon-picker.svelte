<script lang="ts">
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { Button } from '$lib/components/ui/button';
	import { ICON_OPTIONS, resolveIcon } from '$lib/config/icons';
	import { cn } from '$lib/utils';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';

	let {
		value = $bindable('boxes'),
		id
	}: {
		value?: string;
		id?: string;
	} = $props();

	let open = $state(false);
	let SelectedIcon = $derived(resolveIcon(value));

	function pick(iconKey: string) {
		value = iconKey;
		open = false;
	}
</script>

<DropdownMenu.Root bind:open>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button {...props} type="button" variant="outline" {id} class="w-full justify-between font-normal">
				<span class="flex items-center gap-2">
					<SelectedIcon class="size-4" />
					{value}
				</span>
				<ChevronDown class="size-4 opacity-50" />
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content class="w-72 p-2" align="start">
		<div class="grid max-h-64 grid-cols-6 gap-1 overflow-y-auto">
			{#each ICON_OPTIONS as opt (opt.value)}
				{@const OptIcon = resolveIcon(opt.value)}
				<button
					type="button"
					title={opt.label}
					onclick={() => pick(opt.value)}
					class={cn(
						'flex items-center justify-center rounded-md p-2 transition-colors hover:bg-accent',
						value === opt.value && 'bg-accent ring-2 ring-primary ring-offset-1'
					)}
				>
					<OptIcon class="size-4" />
				</button>
			{/each}
		</div>
	</DropdownMenu.Content>
</DropdownMenu.Root>
