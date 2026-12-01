<script lang="ts">
	import LedgerAccountPage from '$lib/components/ledger/ledger-account-page.svelte';

	let { data } = $props();
</script>

<LedgerAccountPage {data} />
