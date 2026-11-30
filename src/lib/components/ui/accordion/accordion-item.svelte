<script lang="ts">
	import { Accordion as AccordionPrimitive } from 'bits-ui';
	import { cn, type WithoutChild } from '$lib/utils';

	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: WithoutChild<AccordionPrimitive.ItemProps> = $props();
</script>

<AccordionPrimitive.Item bind:ref class={cn(className)} {...restProps} />
