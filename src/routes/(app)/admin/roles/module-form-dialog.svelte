<script lang="ts">
	import { enhance } from '$app/forms';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import { invalidateAll } from '$app/navigation';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Switch } from '$lib/components/ui/switch';
	import { toast } from '$lib/components/ui/sonner';
	import { reportFormError } from '$lib/form-errors';
	import IconPicker from '$lib/components/shared/icon-picker.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { ModuleRecord } from '$lib/types';

	let {
		open = $bindable(false),
		module = null
	}: {
		open?: boolean;
		module?: ModuleRecord | null;
	} = $props();

	let loading = $state(false);
	let icon = $state('boxes');
	let active = $state(true);

	$effect(() => {
		if (open) {
			icon = module?.icon ?? 'boxes';
			active = (module?.status ?? 'active') === 'active';
		}
	});

	let isEdit = $derived(!!module);
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{isEdit ? 'Edit Modul' : 'Tambah Modul'}</Dialog.Title>
			<Dialog.Description>
				{isEdit
					? 'Perbarui data modul di bawah ini.'
					: 'Lengkapi data modul baru. Kode dibuat otomatis, dan modul baru ditaruh di urutan paling akhir — geser (drag) di daftar untuk mengatur urutannya.'}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action={isEdit ? '?/updateModule' : '?/createModule'}
			use:enterToNext
			use:enhance={({ formElement }) => {
				loading = true;
				return async ({ result, update }) => {
					loading = false;
					if (result.type === 'success') {
						toast.success(isEdit ? 'Modul berhasil diperbarui.' : 'Modul berhasil ditambahkan.');
						open = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						reportFormError(formElement, result.data);
					}
					await update({ reset: false });
				};
			}}
			class="grid gap-4"
		>
			{#if isEdit}
				<input type="hidden" name="id" value={module?.id} />
				<p class="-mt-1 text-xs text-muted-foreground">Kode: <span class="font-medium text-foreground">{module?.key}</span></p>
			{/if}

			<div class="grid gap-1.5">
				<Label for="label">Nama Modul</Label>
				<Input id="label" name="label" value={module?.label ?? ''} required />
			</div>

			<div class="grid gap-1.5">
				<Label for="icon">Ikon</Label>
				<IconPicker id="icon" bind:value={icon} />
				<input type="hidden" name="icon" value={icon} />
			</div>

			<div class="flex items-center justify-between rounded-md border px-3 py-2.5">
				<div class="flex flex-col">
					<Label for="status">Status</Label>
					<span class="text-xs text-muted-foreground">{active ? 'Active' : 'Inactive'}</span>
				</div>
				<Switch id="status" checked={active} onCheckedChange={(v) => (active = v)} />
			</div>
			<input type="hidden" name="status" value={active ? 'active' : 'inactive'} />

			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={loading}>
					Cancel
				</Button>
				<Button type="submit" disabled={loading}>
					{#if loading}
						<LoaderCircle class="animate-spin" />
					{/if}
					Save
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
