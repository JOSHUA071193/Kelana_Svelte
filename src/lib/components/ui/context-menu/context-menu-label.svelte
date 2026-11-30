<script lang="ts">
	import { ContextMenu as ContextMenuPrimitive } from 'bits-ui';
	import { cn, type WithoutChild } from '$lib/utils';

	let {
		ref = $bindable(null),
		class: className,
		inset,
		...restProps
	}: WithoutChild<ContextMenuPrimitive.GroupHeadingProps> & { inset?: boolean } = $props();
</script>

<ContextMenuPrimitive.GroupHeading
	bind:ref
	data-inset={inset}
	class={cn('px-2 py-1.5 text-sm font-medium data-[inset]:pl-8', className)}
	{...restProps}
/>
