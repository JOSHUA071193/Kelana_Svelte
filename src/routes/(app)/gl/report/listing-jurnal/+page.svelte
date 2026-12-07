<script lang="ts">
	import GlReportPage from '$lib/components/report-gl/gl-report-page.svelte';

	let { data } = $props();
</script>

<GlReportPage {data} />
