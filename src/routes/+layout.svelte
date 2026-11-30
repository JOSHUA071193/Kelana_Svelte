<script lang="ts">
	import '../app.css';
	import { initTheme } from '$lib/theme.svelte';
	import TitleTooltips from '$lib/components/shared/title-tooltips.svelte';

	let { children } = $props();

	$effect(() => {
		initTheme();
	});
</script>

<svelte:head><link rel="icon" type="image/png" href="/images/logo.png" /></svelte:head>
{@render children()}
<TitleTooltips />
