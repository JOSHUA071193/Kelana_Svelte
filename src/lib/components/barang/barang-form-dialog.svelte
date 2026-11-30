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
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import type { Barang, BarangLookups, BarangVariant } from '$lib/types/barang';

	let {
		open = $bindable(false),
		item,
		variant,
		lookups,
		ppnRate
	}: {
		open?: boolean;
		/** null = create. */
		item: Barang | null;
		variant: BarangVariant;
		lookups: BarangLookups;
		ppnRate: number;
	} = $props();

	const creating = $derived(item === null);
	/** Inventory may only change Barcode and Keterangan (old mBarang1_Inventory edit form). */
	const locked = $derived(variant === 'inventory');

	let loading = $state(false);
	let f = $state({
		divisiId: '',
		prinsipalId: '',
		supplierId: '',
		produkGroup: '',
		currId: '',
		kenaPpn: true,
		aktif: true,
		listPrice: 0 as number | null,
		hargaBeli: 0 as number | null,
		tinggi: 0 as number | null,
		lebar: 0 as number | null,
		panjang: 0 as number | null,
		berat: 0 as number | null,
		minStok: 0 as number | null,
		maxStok: 0 as number | null,
		umurStok: 30 as number | null
	});

	$effect(() => {
		if (!open) return;
		// Defaults of the old `New` rule; first Divisi like `min(DivisiID)`, default currency first in the list.
		f = {
			divisiId: item?.divisiId ?? lookups.divisi[0]?.value ?? '',
			prinsipalId: item?.prinsipalId ?? '',
			supplierId: item?.supplierId ?? '',
			produkGroup: item ? canonicalGroup(item.produkGroup) : '',
			currId: item?.currId ?? lookups.currency[0]?.value ?? '',
			kenaPpn: item?.kenaPpn ?? true,
			aktif: item?.aktif ?? true,
			listPrice: item?.listPrice ?? 0,
			hargaBeli: item?.hargaBeli ?? 0,
			tinggi: item?.tinggi ?? 0,
			lebar: item?.lebar ?? 0,
			panjang: item?.panjang ?? 0,
			berat: item?.berat ?? 0,
			minStok: item?.minStok ?? 0,
			maxStok: item?.maxStok ?? 0,
			umurStok: item?.umurStok ?? 30
		};
	});

	/**
	 * Old products spell their group differently from the master ("Belum Ada" / "BELUM ADA") or
	 * carry one the master no longer has ("LUMBAR EPIDURAL"). Map the first to the master's
	 * option, and offer the second as-is so saving without touching it still works.
	 */
	const groupOptions = $derived.by(() => {
		const current = item?.produkGroup ?? '';
		const known = lookups.produkGroup.some((o) => o.value.toLowerCase() === current.toLowerCase());
		return current && !known ? [...lookups.produkGroup, { value: current, label: `${current} (tidak ada di master)` }] : lookups.produkGroup;
	});
	const canonicalGroup = (v: string) => lookups.produkGroup.find((o) => o.value.toLowerCase() === v.toLowerCase())?.value ?? v;

	const hargaJualPpn = $derived(f.kenaPpn ? (f.listPrice ?? 0) * (1 + ppnRate / 100) : 0);

	const labelOf = (opts: { value: string; label: string }[], v: string) => opts.find((o) => o.value === v)?.label;
</script>

{#snippet pick(name: keyof typeof f, label: string, options: { value: string; label: string }[], disabled = false, fallback = '')}
	<div class="grid gap-1.5">
		<Label for={`b-${name}`}>{label}</Label>
		{#if disabled}
			<div class="rounded-md border bg-muted px-3 py-2 text-sm">{fallback || labelOf(options, String(f[name])) || '-'}</div>
		{:else}
			<Select.Root type="single" name={name} value={String(f[name])} onValueChange={(v) => ((f[name] as string) = v)}>
				<Select.Trigger id={`b-${name}`} class="w-full">{labelOf(options, String(f[name])) ?? 'Pilih…'}</Select.Trigger>
				<Select.Content>
					{#each options as o (o.value)}
						<Select.Item value={o.value} label={o.label} />
					{/each}
				</Select.Content>
			</Select.Root>
		{/if}
	</div>
{/snippet}

{#snippet textField(name: string, label: string, value: string, opts: { maxlength?: number; disabled?: boolean; required?: boolean; upper?: boolean } = {})}
	<div class="grid gap-1.5">
		<Label for={`b-${name}`}>{label}</Label>
		{#if opts.disabled}
			<div class="rounded-md border bg-muted px-3 py-2 text-sm">{value || '-'}</div>
		{:else}
			<Input id={`b-${name}`} {name} {value} maxlength={opts.maxlength} required={opts.required} class={opts.upper === false ? '' : 'uppercase'} />
		{/if}
	</div>
{/snippet}

{#snippet numField(name: keyof typeof f, label: string, decimals: number, maxIntegerDigits: number)}
	<div class="grid gap-1.5">
		<Label for={`b-${name}`}>{label}</Label>
		{#if locked}
			<div class="rounded-md border bg-muted px-3 py-2 text-right text-sm tabular-nums">{formatNumber(Number(f[name] ?? 0))}</div>
		{:else}
			<MaskedNumberInput id={`b-${name}`} {name} bind:value={f[name] as number | null} {decimals} {maxIntegerDigits} class="text-right" />
		{/if}
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Barang' : `Edit Barang ${item?.produkId}`}</Dialog.Title>
			<Dialog.Description>
				{locked ? 'Dari menu Inventory hanya Barcode dan Keterangan yang bisa diubah.' : 'Kode & nama otomatis huruf besar.'}
			</Dialog.Description>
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
						toast.success(creating ? 'Barang ditambahkan.' : 'Barang diperbarui.');
						open = false;
						const focusId = (result.data as { focusId?: string })?.focusId;
						const url = new URL(pageState.url);
						url.searchParams.delete('page');
						if (focusId) url.searchParams.set('focus', focusId);
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
					await update({ reset: false });
				};
			}}
			class="grid gap-5"
		>
			<input type="hidden" name="id" value={item?.id ?? ''} />
			<input type="hidden" name="kenaPpn" value={String(f.kenaPpn)} />
			<input type="hidden" name="aktif" value={String(f.aktif)} />

			<section class="grid gap-3">
				<h3 class="text-sm font-semibold text-muted-foreground">General</h3>
				<div class="grid gap-3 sm:grid-cols-2">
					{@render textField('produkId', 'Produk ID', item?.produkId ?? '', { maxlength: 100, disabled: !creating, required: true })}
					{@render textField('namaProduk', 'Nama Produk', item?.namaProduk ?? '', { maxlength: 255, disabled: locked, required: true })}
					{@render pick('produkGroup', 'Produk Group', groupOptions, locked, item?.produkGroup)}
					{@render textField('produkSubGroup', 'Produk Sub Group', item?.produkSubGroup ?? '-', { maxlength: 50, disabled: locked })}
				</div>
				<div class="grid gap-3 sm:grid-cols-2">
					<div class="flex items-center justify-between rounded-md border px-3 py-2">
						<Label for="b-kenaPpn">Kena PPN</Label>
						<Switch id="b-kenaPpn" checked={f.kenaPpn} disabled={locked} onCheckedChange={(v) => (f.kenaPpn = v)} />
					</div>
					{#if !creating}
						<div class="flex items-center justify-between rounded-md border px-3 py-2">
							<Label for="b-aktif">Status Aktif</Label>
							<Switch id="b-aktif" checked={f.aktif} disabled={locked} onCheckedChange={(v) => (f.aktif = v)} />
						</div>
					{/if}
				</div>
			</section>

			<section class="grid gap-3">
				<h3 class="text-sm font-semibold text-muted-foreground">Analisa</h3>
				<div class="grid gap-3 sm:grid-cols-3">
					{@render pick('divisiId', 'Divisi', lookups.divisi, !creating, item?.namaDivisi)}
					{@render pick('prinsipalId', 'Prinsipal', lookups.prinsipal, !creating, item?.namaPrinsipal)}
					{@render pick('supplierId', 'Supplier', lookups.supplier, !creating, item?.namaSupplier)}
				</div>
			</section>

			<section class="grid gap-3">
				<h3 class="text-sm font-semibold text-muted-foreground">Others</h3>
				<div class="grid gap-3 sm:grid-cols-2">
					{@render textField('barcode', 'Barcode', item?.barcode ?? '-', { maxlength: 50, upper: false })}
					{@render textField('keterangan', 'Keterangan', item?.keterangan ?? '-', { maxlength: 250 })}
				</div>
			</section>

			{#if variant !== 'inventory'}
				<section class="grid gap-3">
					<h3 class="text-sm font-semibold text-muted-foreground">Ukuran & Harga</h3>
					<div class="grid gap-3 sm:grid-cols-3">
						{@render textField('satKecil', 'Satuan', item?.satKecil ?? 'PCS', { maxlength: 10 })}
						{#if variant === 'purchase'}
							{@render pick('currId', 'Mata Uang Beli', lookups.currency)}
							{@render numField('hargaBeli', 'Harga Beli', 2, 8)}
						{/if}
						{@render numField('listPrice', 'Harga Jual Retail', 2, 12)}
						<div class="grid gap-1.5">
							<Label>Harga Jual PPN ({ppnRate}%)</Label>
							<div class="rounded-md border bg-muted px-3 py-2 text-right text-sm tabular-nums">{formatNumber(hargaJualPpn)}</div>
						</div>
					</div>
				</section>
			{/if}

			<section class="grid gap-3">
				<h3 class="text-sm font-semibold text-muted-foreground">Berat & Volume</h3>
				<div class="grid gap-3 sm:grid-cols-4">
					{@render numField('tinggi', 'Tinggi (cm)', 2, 10)}
					{@render numField('lebar', 'Lebar', 2, 10)}
					{@render numField('panjang', 'Panjang', 2, 10)}
					{@render numField('berat', 'Berat (kg)', 3, 9)}
					{@render numField('minStok', 'Min Stok', 0, 10)}
					{@render numField('maxStok', 'Max Stok', 0, 10)}
					{@render numField('umurStok', 'Umur Stok', 0, 4)}
				</div>
			</section>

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
