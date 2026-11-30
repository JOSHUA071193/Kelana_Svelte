<script lang="ts">
	import { Separator as SeparatorPrimitive } from 'bits-ui';
	import { cn, type WithoutChildrenOrChild } from '$lib/utils';

	let {
		ref = $bindable(null),
		class: className,
		orientation = 'horizontal',
		...restProps
	}: WithoutChildrenOrChild<SeparatorPrimitive.RootProps> = $props();
</script>

<SeparatorPrimitive.Root
	bind:ref
	{orientation}
	class={cn(
		'bg-border shrink-0 data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px',
		className
	)}
	{...restProps}
/>
