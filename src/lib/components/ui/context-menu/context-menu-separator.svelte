<script lang="ts">
	import { ContextMenu as ContextMenuPrimitive } from 'bits-ui';
	import { cn, type WithoutChild } from '$lib/utils';

	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: WithoutChild<ContextMenuPrimitive.SeparatorProps> = $props();
</script>

<ContextMenuPrimitive.Separator bind:ref class={cn('bg-border -mx-1 my-1 h-px', className)} {...restProps} />
