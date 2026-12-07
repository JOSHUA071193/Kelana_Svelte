<script lang="ts">
	import GlStatementPrint from '$lib/components/report-gl/gl-statement-print.svelte';

	let { data } = $props();
</script>

<GlStatementPrint {data} />
