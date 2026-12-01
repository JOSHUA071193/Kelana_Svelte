<script lang="ts">
	import MasterPage from '$lib/components/master/master-page.svelte';

	let { data } = $props();
</script>

<MasterPage {data} />
