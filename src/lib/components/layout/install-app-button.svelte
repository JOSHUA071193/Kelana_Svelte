<script lang="ts">
	/**
	 * Top bar button to install the PWA — shown only while installing is possible: the
	 * browser's own dialog on Chrome/Edge, the Add to Home Screen steps on iPhone/iPad.
	 * See $lib/pwa-install.svelte.ts.
	 */
	import { Button } from '$lib/components/ui/button';
	import Tip from '$lib/components/shared/tip.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { toast } from '$lib/components/ui/sonner';
	import { initPwaInstall, promptInstall, pwaInstall } from '$lib/pwa-install.svelte';
	import Download from '@lucide/svelte/icons/download';
	import Share from '@lucide/svelte/icons/share';
	import SquarePlus from '@lucide/svelte/icons/square-plus';

	/** `icon` for the top bar; `text` — a labelled full-width button — for the login page. */
	let { variant = 'icon' }: { variant?: 'icon' | 'text' } = $props();

	$effect(() => {
		initPwaInstall();
	});

	let iosOpen = $state(false);

	async function install() {
		if (pwaInstall.canPrompt) {
			if (await promptInstall()) toast.success('Jaya Kelana ERP sedang dipasang sebagai aplikasi.');
		} else if (pwaInstall.showIosSteps) {
			iosOpen = true;
		}
	}
</script>

{#if pwaInstall.canPrompt || pwaInstall.showIosSteps}
	{#if variant === 'text'}
		<Button type="button" variant="outline" class="mt-3 w-full" onclick={install}>
			<Download />
			Install aplikasi
		</Button>
	{:else}
		<Tip label="Install aplikasi">
			{#snippet children(tip)}
				<Button {...tip} variant="ghost" size="icon" onclick={install}>
					<Download class="size-4.5" />
					<span class="sr-only">Install aplikasi</span>
				</Button>
			{/snippet}
		</Tip>
	{/if}
{/if}

<Dialog.Root bind:open={iosOpen}>
	<Dialog.Content class="sm:max-w-sm">
		<Dialog.Header>
			<Dialog.Title>Install Jaya Kelana ERP</Dialog.Title>
			<Dialog.Description>Pasang di layar utama supaya bisa dibuka seperti aplikasi.</Dialog.Description>
		</Dialog.Header>
		<ol class="grid gap-3 text-sm">
			<li class="flex items-start gap-3">
				<span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">1</span>
				<span>
					Buka halaman ini di <strong>Safari</strong>, lalu ketuk tombol
					<Share class="inline size-4 align-text-bottom" aria-label="Share" /> <strong>Share</strong>.
				</span>
			</li>
			<li class="flex items-start gap-3">
				<span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">2</span>
				<span>
					Pilih <SquarePlus class="inline size-4 align-text-bottom" aria-hidden="true" />
					<strong>Add to Home Screen</strong> (Tambah ke Layar Utama).
				</span>
			</li>
			<li class="flex items-start gap-3">
				<span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">3</span>
				<span>Ketuk <strong>Add</strong>. Ikon Jaya Kelana ERP muncul di layar utama.</span>
			</li>
		</ol>
		<Dialog.Footer>
			<Button type="button" onclick={() => (iosOpen = false)}>Mengerti</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
