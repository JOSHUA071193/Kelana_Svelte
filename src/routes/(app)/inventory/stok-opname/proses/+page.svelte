<script lang="ts">
	import StokOpnamePage from '$lib/components/stok-opname/stok-opname-page.svelte';

	let { data } = $props();
</script>

<StokOpnamePage {data} />
