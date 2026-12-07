<script lang="ts">
	import GlJurnalPage from '$lib/components/gl-jurnal/gl-jurnal-page.svelte';

	let { data } = $props();
</script>

<GlJurnalPage {data} />
