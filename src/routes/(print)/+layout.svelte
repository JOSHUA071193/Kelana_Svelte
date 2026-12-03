<script lang="ts">
	import { onMount } from 'svelte';
	import { isEmbedded } from '$lib/print';

	let { children } = $props();

	// Inside the print-preview popup: hide the page's own toolbar (the popup has the buttons).
	onMount(() => {
		if (isEmbedded()) document.documentElement.classList.add('print-embedded');
	});
</script>

{@render children()}

<style>
	:global(html.print-embedded .toolbar) {
		display: none !important;
	}
</style>
