<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Tooltip from '$lib/components/ui/tooltip';

	/**
	 * A tooltip in the app's own style, in place of the browser's `title` bubble. Wraps one trigger:
	 * the children snippet gets the props to spread onto it (`<Button {...props}>`). When the
	 * trigger is also a dropdown or sheet trigger, merge both prop sets with `mergeProps`.
	 */
	let {
		label,
		side = 'bottom',
		children
	}: {
		label: string;
		side?: 'top' | 'bottom' | 'left' | 'right';
		children: Snippet<[Record<string, unknown>]>;
	} = $props();
</script>

<Tooltip.Provider delayDuration={300} disableHoverableContent>
	<Tooltip.Root>
		<Tooltip.Trigger>
			{#snippet child({ props })}
				{@render children(props)}
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content {side}>{label}</Tooltip.Content>
	</Tooltip.Root>
</Tooltip.Provider>
