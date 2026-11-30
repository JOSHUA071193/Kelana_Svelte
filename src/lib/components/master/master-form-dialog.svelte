<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Switch } from '$lib/components/ui/switch';
	import { toast } from '$lib/components/ui/sonner';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { MasterFieldMeta, MasterOption, MasterRow, MasterTabMeta } from '$lib/master/types';

	let {
		open = $bindable(false),
		tab,
		prefix = '',
		item
	}: {
		open?: boolean;
		tab: MasterTabMeta;
		/** The grid's URL parameter prefix, so the saved row is focused in the right grid. */
		prefix?: string;
		/** null = create. */
		item: MasterRow | null;
	} = $props();

	let loading = $state(false);
	/** Switch/select values, which have no native input to read back. */
	let values = $state<Record<string, string | boolean>>({});

	const formFields = $derived(tab.fields.filter((f) => f.form !== false && (item !== null || f.createForm !== false)));

	/** Select choices: an optional one can be cleared; an old code the master lost is still shown. */
	const NONE = '__none';
	function choices(f: MasterFieldMeta): MasterOption[] {
		const list = [...(f.options ?? [])];
		const v = String(values[f.name] ?? '');
		if (v && !list.some((o) => o.value === v)) list.push({ value: v, label: `${v} (tidak ada di master)` });
		return f.required ? list : [{ value: NONE, label: '— Tidak ada —' }, ...list];
	}

	$effect(() => {
		if (!open) return;
		const next: Record<string, string | boolean> = {};
		for (const f of tab.fields) {
			if (f.type === 'bool' || f.type === 'select') {
				next[f.name] = item
					? ((item[f.name] as string | boolean) ?? '')
					: f.defaultFirst
						? (f.options?.[0]?.value ?? '')
						: (f.default ?? (f.type === 'bool' ? false : ''));
			}
		}
		values = next;
	});

</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>{item ? 'Edit' : 'Tambah'} {tab.title}</Dialog.Title>
			<Dialog.Description>{item ? 'Perbarui data di bawah ini.' : 'Isi data baru di bawah ini.'}</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/save"
			use:enterToNext
			use:enhance={() => {
				loading = true;
				return async ({ result, update }) => {
					loading = false;
					if (result.type === 'success') {
						toast.success(item ? 'Data berhasil diperbarui.' : 'Data berhasil ditambahkan.');
						open = false;
						const focusId = (result.data as { focusId?: string })?.focusId;
						if (focusId) {
							const url = new URL(pageState.url);
							url.searchParams.delete(`${prefix}page`);
							url.searchParams.set(`${prefix}focus`, focusId);
							await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
						} else {
							await invalidateAll();
						}
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
					await update({ reset: false });
				};
			}}
			class="grid gap-4"
		>
			<input type="hidden" name="tab" value={tab.id} />
			<input type="hidden" name="id" value={item?.id ?? ''} />

			{#each formFields as f (f.name)}
				{#if f.type === 'bool'}
					<input type="hidden" name={f.name} value={String(values[f.name] === true)} />
					<div class="flex items-center justify-between rounded-md border px-3 py-2.5">
						<Label for={`mf-${f.name}`}>{f.label}</Label>
						<Switch id={`mf-${f.name}`} checked={values[f.name] === true} onCheckedChange={(v) => (values[f.name] = v)} />
					</div>
				{:else if f.type === 'select'}
					<div class="grid gap-1.5">
						<Label for={`mf-${f.name}`}>{f.label}</Label>
						<input type="hidden" name={f.name} value={String(values[f.name] ?? '')} />
						<Select.Root type="single" value={String(values[f.name] || (f.required ? '' : NONE))} onValueChange={(v) => (values[f.name] = v === NONE ? '' : v)}>
							<Select.Trigger id={`mf-${f.name}`} class="w-full">
								{choices(f).find((o) => o.value === (values[f.name] || NONE))?.label ?? 'Pilih…'}
							</Select.Trigger>
							<Select.Content>
								{#each choices(f) as opt (opt.value)}
									<Select.Item value={opt.value} label={opt.label} />
								{/each}
							</Select.Content>
						</Select.Root>
					</div>
				{:else if f.type === 'password'}
					<div class="grid gap-1.5">
						<Label for={`mf-${f.name}`}>{f.label}</Label>
						<Input
							id={`mf-${f.name}`}
							name={f.name}
							type="password"
							autocomplete="new-password"
							maxlength={f.length}
							placeholder={item ? 'Kosongkan bila tidak diubah' : ''}
						/>
					</div>
				{:else if f.isKey && item}
					<div class="grid gap-1.5">
						<Label>{f.label}</Label>
						<div class="rounded-md border bg-muted px-3 py-2 text-sm font-medium">{item[f.name]}</div>
					</div>
				{:else}
					<div class="grid gap-1.5">
						<Label for={`mf-${f.name}`}>{f.label}</Label>
						<Input
							id={`mf-${f.name}`}
							name={f.name}
							value={item ? String(item[f.name] ?? '') : ''}
							maxlength={f.length}
							required={f.required}
							class={f.uppercase ? 'uppercase' : ''}
							placeholder={f.autoHint}
						/>
					</div>
				{/if}
			{/each}

			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={loading}>Batal</Button>
				<Button type="submit" disabled={loading}>
					{#if loading}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
