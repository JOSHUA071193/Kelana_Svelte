<script lang="ts">
	import EmptyModule from '$lib/components/shared/empty-module.svelte';

	let { data } = $props();
</script>

<svelte:head>
	<title>{data.title} — Jaya Kelana ERP System</title>
</svelte:head>

<div class="space-y-4">
	<div>
		<h1 class="text-2xl font-bold tracking-tight">{data.title}</h1>
		<p class="text-sm text-muted-foreground mt-1">{data.moduleName}</p>
	</div>
	<EmptyModule
		title="Belum dimigrasi"
		description={'Halaman ini sedang dalam proses migrasi.'}
	/>
</div>
