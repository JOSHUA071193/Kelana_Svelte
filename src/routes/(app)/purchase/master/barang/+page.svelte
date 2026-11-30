<script lang="ts">
	import BarangPage from '$lib/components/barang/barang-page.svelte';

	let { data } = $props();
</script>

<BarangPage {data} />
