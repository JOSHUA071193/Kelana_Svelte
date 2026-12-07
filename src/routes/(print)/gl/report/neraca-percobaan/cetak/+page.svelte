<script lang="ts">
	import GlReportPrint from '$lib/components/report-gl/gl-report-print.svelte';

	let { data } = $props();
</script>

<GlReportPrint {data} />
