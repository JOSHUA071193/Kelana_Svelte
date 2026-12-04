<script lang="ts">
	import ArapReportPrint from '$lib/components/report-arap/arap-report-print.svelte';

	let { data } = $props();
</script>

<ArapReportPrint {data} />
