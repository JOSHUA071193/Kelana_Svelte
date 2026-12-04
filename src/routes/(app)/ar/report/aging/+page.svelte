<script lang="ts">
	import ArapReportPage from '$lib/components/report-arap/arap-report-page.svelte';

	let { data } = $props();
</script>

<ArapReportPage {data} />
