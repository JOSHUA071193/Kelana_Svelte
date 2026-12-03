<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import Printer from '@lucide/svelte/icons/printer';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';

	/**
	 * The report / document print preview: the print page (a route under (print)) in an iframe,
	 * with a Print button that prints the iframe. Open it by setting `src`; closing clears it.
	 */
	let { src = $bindable<string | null>(null), title = 'Preview Cetak' }: { src?: string | null; title?: string } = $props();

	let frame = $state<HTMLIFrameElement | null>(null);
	let loading = $state(true);

	$effect(() => {
		if (src) loading = true;
	});

	const print = () => frame?.contentWindow?.print();
</script>

<Dialog.Root open={src !== null} onOpenChange={(o) => !o && (src = null)}>
	<Dialog.Content class="flex h-[92vh] max-h-[92vh] flex-col gap-3 overflow-hidden p-4 sm:max-w-5xl">
		<Dialog.Header>
			<Dialog.Title>{title}</Dialog.Title>
		</Dialog.Header>
		<div class="relative min-h-0 flex-1 overflow-hidden rounded-md border bg-[#f3f4f6]">
			{#if src}
				<iframe bind:this={frame} {src} title={title} class="h-full w-full" onload={() => (loading = false)}></iframe>
			{/if}
			{#if loading}
				<div class="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
					<span class="inline-flex items-center gap-2"><LoaderCircle class="size-4 animate-spin" /> Memuat…</span>
				</div>
			{/if}
		</div>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (src = null)}>Tutup</Button>
			<Button onclick={print} disabled={loading}><Printer /> Print</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
