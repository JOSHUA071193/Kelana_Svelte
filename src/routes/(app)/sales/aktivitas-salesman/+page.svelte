<script lang="ts">
	import AktivitasPage from '$lib/components/aktivitas/aktivitas-page.svelte';

	let { data } = $props();
</script>

<AktivitasPage {data} base="/sales/aktivitas-salesman" title="Aktivitas Harian Salesman" />
