<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';

	let {
		open = $bindable(false),
		title = 'Hapus data?',
		description = 'Tindakan ini tidak dapat dibatalkan.',
		confirmLabel = 'Delete',
		cancelLabel = 'Cancel',
		loading = false,
		confirmVariant = 'destructive',
		onConfirm
	}: {
		open?: boolean;
		title?: string;
		description?: string;
		confirmLabel?: string;
		cancelLabel?: string;
		loading?: boolean;
		/** Red for a delete (the default); `default` for a confirm that destroys nothing, like Save or Approve. */
		confirmVariant?: 'destructive' | 'default';
		onConfirm: () => void;
	} = $props();
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{title}</Dialog.Title>
			<!-- pre-line: a description may be several lines (a name, a date, then the question). -->
			<Dialog.Description class="whitespace-pre-line">{description}</Dialog.Description>
		</Dialog.Header>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (open = false)} disabled={loading}>{cancelLabel}</Button>
			<Button variant={confirmVariant} onclick={onConfirm} disabled={loading}>
				{#if loading}
					<LoaderCircle class="animate-spin" />
				{/if}
				{confirmLabel}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
