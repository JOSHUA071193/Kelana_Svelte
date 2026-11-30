<script lang="ts">
	import { Tooltip as TooltipPrimitive } from 'bits-ui';
	import { cn, type WithoutChild } from '$lib/utils';

	let {
		ref = $bindable(null),
		sideOffset = 6,
		class: className,
		children,
		...restProps
	}: WithoutChild<TooltipPrimitive.ContentProps> = $props();
</script>

<TooltipPrimitive.Portal>
	<TooltipPrimitive.Content
		bind:ref
		{sideOffset}
		class={cn(
			'bg-foreground text-background data-[state=closed]:animate-out data-[state=delayed-open]:animate-in data-[state=instant-open]:animate-in data-[state=closed]:fade-out-0 data-[state=delayed-open]:fade-in-0 data-[state=instant-open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=delayed-open]:zoom-in-95 z-50 w-fit max-w-xs rounded-md px-2.5 py-1.5 text-xs leading-tight font-medium shadow-md',
			className
		)}
		{...restProps}
	>
		{@render children?.()}
	</TooltipPrimitive.Content>
</TooltipPrimitive.Portal>
