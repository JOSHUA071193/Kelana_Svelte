<script lang="ts">
	import StokAkhirPage from '$lib/components/report/stok-akhir-page.svelte';

	let { data } = $props();
</script>

<StokAkhirPage {data} base="/inventory/report/stok-akhir" />
