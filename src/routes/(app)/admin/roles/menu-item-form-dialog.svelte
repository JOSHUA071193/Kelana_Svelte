<script lang="ts">
	import { enhance } from '$app/forms';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import { invalidateAll } from '$app/navigation';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Switch } from '$lib/components/ui/switch';
	import * as Select from '$lib/components/ui/select';
	import { toast } from '$lib/components/ui/sonner';
	import { reportFormError } from '$lib/form-errors';
	import { MENU_GROUP_LABEL } from '$lib/types';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { MenuGroupLevel, MenuItemRecord } from '$lib/types';

	let {
		open = $bindable(false),
		menuItem = null,
		fixedModuleKey = '',
		defaultLevel = 0,
		moduleOptions,
		allMenuItems
	}: {
		open?: boolean;
		menuItem?: MenuItemRecord | null;
		fixedModuleKey?: string;
		/** Create only — the Group picked on the Sub Modul tab, so a new row lands in the list being viewed. */
		defaultLevel?: MenuGroupLevel;
		moduleOptions: { value: string; label: string }[];
		allMenuItems: MenuItemRecord[];
	} = $props();

	const LEVEL_OPTIONS: { value: string; label: string }[] = [
		{ value: '0', label: 'Tanpa Group (Level 0)' },
		{ value: '1', label: `${MENU_GROUP_LABEL[1]} (Level 1)` },
		{ value: '2', label: `${MENU_GROUP_LABEL[2]} (Level 2)` },
		{ value: '3', label: `${MENU_GROUP_LABEL[3]} (Level 3)` }
	];

	let loading = $state(false);
	let moduleKey = $state('');
	let label = $state('');
	let level = $state('0');
	let active = $state(true);
	let position = $state('1');
	/** Edit only — the Sub Modul's current path, editable by hand. */
	let path = $state('');

	let siblings = $derived(allMenuItems.filter((m) => m.moduleKey === moduleKey && m.id !== menuItem?.id));
	let positionOptions = $derived(
		Array.from({ length: siblings.length + 1 }, (_, i) => {
			const n = i + 1;
			const isLast = n === siblings.length + 1;
			return { value: String(n), label: isLast ? `${n} — Paling akhir` : `${n}` };
		})
	);

	function slugPreview(text: string) {
		return text
			.toLowerCase()
			.normalize('NFKD')
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '');
	}
	// Mirrors the server's buildPath: the Modul's *name* slugged, not its id. Only meaningful on
	// create — an existing Sub Modul keeps the path it has.
	let pathPreview = $derived.by(() => {
		if (menuItem) return menuItem.path;
		const moduleSlug = slugPreview(moduleOptions.find((m) => m.value === moduleKey)?.label ?? '') || 'modul';
		const slug = slugPreview(label) || 'menu';
		return level === '3' ? `/${moduleSlug}/report/${slug}` : `/${moduleSlug}/${slug}`;
	});

	$effect(() => {
		if (open) {
			moduleKey = menuItem?.moduleKey ?? fixedModuleKey ?? moduleOptions[0]?.value ?? '';
			label = menuItem?.label ?? '';
			level = String(menuItem?.level ?? defaultLevel);
			active = (menuItem?.status ?? 'active') === 'active';
			path = menuItem?.path ?? '';
			if (menuItem) {
				const sorted = allMenuItems
					.filter((m) => m.moduleKey === menuItem.moduleKey)
					.sort((a, b) => a.order - b.order);
				const currentIndex = sorted.findIndex((m) => m.id === menuItem.id);
				position = String(currentIndex === -1 ? 1 : currentIndex + 1);
			} else {
				position = String(siblings.length + 1);
			}
		}
	});

	let isEdit = $derived(!!menuItem);
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{isEdit ? 'Edit Sub Modul' : 'Tambah Sub Modul'}</Dialog.Title>
			<Dialog.Description>
				{isEdit
					? 'Perbarui data sub modul di bawah ini.'
					: 'Lengkapi data sub modul baru. Kode dan Path dibuat otomatis.'}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action={isEdit ? '?/updateMenuItem' : '?/createMenuItem'}
			use:enterToNext
			use:enhance={({ formElement }) => {
				loading = true;
				return async ({ result, update }) => {
					loading = false;
					if (result.type === 'success') {
						toast.success(isEdit ? 'Sub modul berhasil diperbarui.' : 'Sub modul berhasil ditambahkan.');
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
				<input type="hidden" name="id" value={menuItem?.id} />
				<p class="-mt-1 text-xs text-muted-foreground">Kode: <span class="font-medium text-foreground">{menuItem?.key}</span></p>
			{/if}

			<div class="grid gap-1.5">
				<Label for="moduleKey">Modul</Label>
				{#if isEdit}
					<Select.Root type="single" name="moduleKey" bind:value={moduleKey}>
						<Select.Trigger id="moduleKey">
							{moduleOptions.find((m) => m.value === moduleKey)?.label ?? 'Pilih modul'}
						</Select.Trigger>
						<Select.Content>
							{#each moduleOptions as opt (opt.value)}
								<Select.Item value={opt.value} label={opt.label} />
							{/each}
						</Select.Content>
					</Select.Root>
				{:else}
					<div id="moduleKey" class="flex h-9 items-center rounded-md border bg-muted px-3 text-sm">
						{moduleOptions.find((m) => m.value === moduleKey)?.label ?? moduleKey}
					</div>
					<input type="hidden" name="moduleKey" value={moduleKey} />
				{/if}
			</div>

			<div class="grid gap-1.5">
				<Label for="label">Nama Sub Modul</Label>
				<Input id="label" name="label" bind:value={label} required />
			</div>

			<div class="grid gap-1.5">
				<Label for="level">Group (Level)</Label>
				<Select.Root type="single" name="level" bind:value={level}>
					<Select.Trigger id="level">
						{LEVEL_OPTIONS.find((l) => l.value === level)?.label}
					</Select.Trigger>
					<Select.Content>
						{#each LEVEL_OPTIONS as opt (opt.value)}
							<Select.Item value={opt.value} label={opt.label} />
						{/each}
					</Select.Content>
				</Select.Root>
			</div>

			{#if isEdit}
				<div class="grid gap-1.5">
					<Label for="path">Path</Label>
					<Input id="path" name="path" bind:value={path} class="font-mono" required />
					<p class="text-xs text-muted-foreground">
						Alamat halaman di kode. Tidak ikut berubah saat nama, modul, atau level diedit — ubah
						hanya bila halamannya memang dipindah (contoh: <span class="font-mono">/master/salesman</span>).
					</p>
				</div>
			{:else}
				<p class="-mt-2 text-xs text-muted-foreground">
					Path: <span class="font-mono text-foreground">{pathPreview}</span>
				</p>
			{/if}

			<div class="grid gap-1.5">
				<Label for="position">Urutan</Label>
				<Select.Root type="single" name="position" bind:value={position}>
					<Select.Trigger id="position">
						{positionOptions.find((p) => p.value === position)?.label ?? position}
					</Select.Trigger>
					<Select.Content>
						{#each positionOptions as opt (opt.value)}
							<Select.Item value={opt.value} label={opt.label} />
						{/each}
					</Select.Content>
				</Select.Root>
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
