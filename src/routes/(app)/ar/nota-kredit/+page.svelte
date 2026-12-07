<script lang="ts">
	import NotaPage from '$lib/components/nota/nota-page.svelte';

	let { data } = $props();
</script>

<NotaPage {data} />
