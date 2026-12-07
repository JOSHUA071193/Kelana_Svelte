<script lang="ts">
	import GlStatementPage from '$lib/components/report-gl/gl-statement-page.svelte';

	let { data } = $props();
</script>

<GlStatementPage {data} />
