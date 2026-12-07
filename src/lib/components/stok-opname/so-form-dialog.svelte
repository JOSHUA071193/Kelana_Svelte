<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Textarea } from '$lib/components/ui/textarea';
	import { toast } from '$lib/components/ui/sonner';
	import DateField from '$lib/components/shared/date-field.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { todayIso } from '$lib/field-format';
	import type { Option, SoLookups, StokOpname } from '$lib/types/stok-opname';

	/**
	 * tOpname11 createForm1 (New, and the Edit that used the same form). Divisi, prinsipal and
	 * warehouse decide which products "Generate Form Stok Opname" brings in, so they are fixed once
	 * lines exist.
	 */
	let {
		open = $bindable(false),
		item,
		lookups
	}: { open?: boolean; item: StokOpname | null; lookups: SoLookups } = $props();

	const creating = $derived(item === null);
	const locked = $derived(!!item && item.totalItem > 0);
	let saving = $state(false);
	let f = $state({ tgl: '', divisiId: '', prinsipalId: '', gudangId: '', orderReff: '-', keterangan: '-' });
	let seededFor = $state<string | null | undefined>(undefined);
	$effect(() => {
		if (!open) {
			seededFor = undefined;
			return;
		}
		const key = item?.id ?? null;
		if (seededFor === key) return;
		seededFor = key;
		// The old New rule: today, Reff and Keterangan '-', the member's first divisi.
		f = {
			tgl: item?.tgl ?? todayIso(),
			divisiId: item?.divisiId ?? lookups.divisi[0]?.value ?? '',
			prinsipalId: item?.prinsipalId ?? '',
			gudangId: item?.gudangId ?? '',
			orderReff: item?.orderReff ?? '-',
			keterangan: item?.keterangan ?? '-'
		};
	});
	const shown = (list: Option[], v: string, empty: string) => (v ? (list.find((o) => o.value === v)?.label ?? v) : empty);
</script>

{#snippet staticField(label: string, value: string)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm" title={value}>{value || '-'}</div>
	</div>
{/snippet}

{#snippet picker(id: string, label: string, list: Option[], value: string, set: (v: string) => void, empty: string)}
	<div class="grid min-w-0 gap-1.5">
		<Label for={id}>{label} *</Label>
		<Select.Root type="single" {value} onValueChange={set}>
			<Select.Trigger {id} class="w-full min-w-0" title={shown(list, value, empty)}><span class="truncate">{shown(list, value, empty)}</span></Select.Trigger>
			<Select.Content>
				{#each list as o (o.value)}<Select.Item value={o.value} label={o.label} />{:else}<div class="px-2 py-1.5 text-sm text-muted-foreground">Tidak ada data.</div>{/each}
			</Select.Content>
		</Select.Root>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(760px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Form Stok Opname' : `Form Stok Opname — ${item?.orderReff}`}</Dialog.Title>
			<Dialog.Description>
				{creating ? 'Simpan form, lalu klik kanan → Generate Form Stok Opname untuk mengisi daftar barang.' : `${item?.namaPrinsipal} · ${item?.namaGudang}`}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/save"
			use:enterToNext
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				const missing = !f.tgl
					? 'Tanggal Opname wajib diisi.'
					: !f.divisiId
						? 'Divisi ID# wajib dipilih.'
						: !f.prinsipalId
							? 'Prinsipal ID# wajib dipilih.'
							: !f.gudangId
								? 'Untuk Gudang# wajib dipilih.'
								: '';
				if (missing) {
					toast.error(missing);
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success(creating ? 'Form stok opname dibuat.' : 'Form stok opname diperbarui.');
						open = false;
						const url = new URL(pageState.url);
						url.searchParams.delete('so');
						if (creating) url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={item?.id ?? ''} />
			<input type="hidden" name="divisiId" value={f.divisiId} />
			<input type="hidden" name="prinsipalId" value={f.prinsipalId} />
			<input type="hidden" name="gudangId" value={f.gudangId} />
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="grid min-w-0 gap-1.5">
					<Label for="so-tgl">Tanggal Opname *</Label>
					<DateField id="so-tgl" name="tgl" bind:value={f.tgl} required />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="so-reff">Reff. Opname# *</Label>
					<Input id="so-reff" name="orderReff" bind:value={f.orderReff} maxlength={25} required class="uppercase" />
				</div>
				{#if locked}
					{@render staticField('Divisi ID#', shown(lookups.divisi, f.divisiId, ''))}
					{@render staticField('Prinsipal ID#', shown(lookups.prinsipal, f.prinsipalId, ''))}
					{@render staticField('Untuk Gudang#', shown(lookups.gudang, f.gudangId, ''))}
				{:else}
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label>Divisi ID# *</Label>
						<div class="flex flex-wrap gap-1 rounded-md border p-1">
							{#each lookups.divisi as o (o.value)}
								<button
									type="button"
									class={['flex-1 rounded px-2 py-1 text-sm whitespace-nowrap', f.divisiId === o.value ? 'bg-primary text-primary-foreground' : 'hover:bg-muted']}
									aria-pressed={f.divisiId === o.value}
									onclick={() => (f.divisiId = o.value)}>{o.label}</button
								>
							{:else}
								<span class="px-2 py-1 text-sm text-muted-foreground">Belum ada divisi.</span>
							{/each}
						</div>
					</div>
					{@render picker('so-prinsipal', 'Prinsipal ID#', lookups.prinsipal, f.prinsipalId, (v) => (f.prinsipalId = v), 'Pilih prinsipal…')}
					{@render picker('so-gudang', 'Untuk Gudang#', lookups.gudang, f.gudangId, (v) => (f.gudangId = v), 'Pilih gudang…')}
				{/if}
			</div>
			<div class="grid min-w-0 gap-1.5">
				<Label for="so-ket">Keterangan</Label>
				<Textarea id="so-ket" name="keterangan" bind:value={f.keterangan} maxlength={100} rows={2} class="uppercase" />
			</div>
			{#if locked}
				<p class="text-xs text-muted-foreground">Daftar barang sudah digenerate. Untuk mengganti divisi, prinsipal atau gudang, hapus dulu semua detail.</p>
			{/if}
			<div class="flex justify-end gap-2">
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</div>
		</form>
	</Dialog.Content>
</Dialog.Root>
