<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';

	/**
	 * One right-click menu for a whole grid, opened where the pointer is. A `ContextMenu` per row
	 * cost a menu component in every row — on a day list of 400 rows that was a large part of the
	 * time to draw the grid. The page opens this from the row's `oncontextmenu` with `openAt`, and
	 * keeps which row it was for the items to act on.
	 */
	let { open = $bindable(false), children }: { open?: boolean; children: Snippet } = $props();

	let x = $state(0);
	let y = $state(0);

	/** Opens the menu at the pointer instead of the browser's own. */
	export function openAt(event: MouseEvent) {
		event.preventDefault();
		x = event.clientX;
		y = event.clientY;
		open = true;
	}
</script>

<DropdownMenu.Root bind:open>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<span {...props} aria-hidden="true" tabindex="-1" class="pointer-events-none fixed size-px" style="left: {x}px; top: {y}px"></span>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="start" class="min-w-48">
		{@render children()}
	</DropdownMenu.Content>
</DropdownMenu.Root>
