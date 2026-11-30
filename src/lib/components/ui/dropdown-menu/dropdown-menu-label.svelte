<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';
	import { cn, type WithoutChild } from '$lib/utils';

	let {
		ref = $bindable(null),
		class: className,
		inset,
		...restProps
	}: WithoutChild<DropdownMenuPrimitive.GroupHeadingProps> & { inset?: boolean } = $props();
</script>

<DropdownMenuPrimitive.GroupHeading
	bind:ref
	data-inset={inset}
	class={cn('px-2 py-1.5 text-sm font-medium data-[inset]:pl-8', className)}
	{...restProps}
/>
