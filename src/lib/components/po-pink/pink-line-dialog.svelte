<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import { formatNumber } from '$lib/format';
	import { computePink, type PinkLine, type PinkProduk } from '$lib/types/po-pink';

	/**
	 * One item (tPraPurchaseOrder2 createForm1 / editForm1). PO-Stok: Qty P.O. Pink typed. PO-Sales:
	 * Qty Sales typed, the warehouse covers what it can (Qty P.O. Putih) and the rest is the PO Pink.
	 */
	let { open = $bindable(false), ppId, jenis, line }: { open?: boolean; ppId: string; jenis: string; line: PinkLine | null } = $props();

	const creating = $derived(line === null);
	const sales = $derived(jenis === 'Sales');
	let saving = $state(false);
	let produk = $state<PinkProduk | null>(null);
	let rows = $state<PinkProduk[]>([]);
	let loading = $state(false);
	let pickerOpen = $state(false);
	let qty = $state<number | null>(0);
	let qtySo = $state<number | null>(0);

	$effect(() => {
		if (!open) return;
		produk = null;
		qty = line?.qty ?? 0;
		qtySo = line?.qtySo ?? 0;
		if (!line) load();
	});

	async function load() {
		loading = true;
		try {
			const res = await fetch(`/sales/po-pink/lookup?kind=produk&pp=${encodeURIComponent(ppId)}`);
			if (!res.ok) throw new Error(String(res.status));
			rows = await res.json();
		} catch {
			toast.error('Gagal memuat daftar produk.');
			rows = [];
		} finally {
			loading = false;
		}
	}

	const stok = $derived(line ? line.qtyAkhir : Number(produk?.stok ?? 0));
	const t = $derived(computePink(jenis, { qty: qty ?? 0, qtySo: qtySo ?? 0, qtyAkhir: stok }));
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="grid-cols-1 sm:max-w-xl">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Barang' : `Edit Barang ${line?.stokId}`}</Dialog.Title>
			<Dialog.Description>
				{sales ? 'PO-Sales: isi Qty Sales; stok Gudang Utama dipakai dulu (PO Putih), sisanya masuk PO Pink.' : 'PO-Stok: isi Qty P.O. Pink.'}
			</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/lineSave"
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				if (creating && !produk) {
					toast.error('Produk wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success(creating ? 'Barang ditambahkan.' : 'Barang diperbarui.');
						open = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={ppId} />
			<input type="hidden" name="lineId" value={line?.id ?? ''} />
			<input type="hidden" name="idProduk" value={produk?.idProduk ?? ''} />
			{#if creating}
				<div class="grid min-w-0 gap-1.5">
					<Label>Kode Produk *</Label>
					<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={loading} onclick={() => (pickerOpen = true)}>
						<span class="truncate">{produk ? `${produk.produkId} — ${produk.namaProduk}` : loading ? 'Memuat produk…' : 'Pilih produk…'}</span>
						<Search class="opacity-60" />
					</Button>
				</div>
			{:else}
				{@render staticField('Kode Produk', line?.stokId ?? '')}
			{/if}
			{@render staticField('Nama Produk', line?.namaProduk ?? produk?.namaProduk ?? '')}
			<div class="grid gap-3 sm:grid-cols-2">
				{@render staticField('Satuan', line?.satuan ?? produk?.satKecil ?? '')}
				{@render staticField('Qty Gudang Utama', formatNumber(stok), true)}
			</div>
			<div class="grid gap-3 sm:grid-cols-3">
				{#if sales}
					<div class="grid min-w-0 gap-1.5">
						<Label for="pl-so">Qty Sales *</Label>
						<MaskedNumberInput id="pl-so" name="qtySo" bind:value={qtySo} decimals={0} maxIntegerDigits={12} class="text-right" />
					</div>
					{@render staticField('Qty P.O. Putih', formatNumber(t.qtyAvailable), true)}
					{@render staticField('Qty P.O. Pink', formatNumber(t.qty), true)}
					<input type="hidden" name="qty" value="0" />
				{:else}
					{@render staticField('Qty Sales', formatNumber(0), true)}
					{@render staticField('Qty P.O. Putih', formatNumber(0), true)}
					<div class="grid min-w-0 gap-1.5">
						<Label for="pl-qty">Qty P.O. Pink *</Label>
						<MaskedNumberInput id="pl-qty" name="qty" bind:value={qty} decimals={0} maxIntegerDigits={12} class="text-right" />
					</div>
					<input type="hidden" name="qtySo" value="0" />
				{/if}
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<LookupPickerDialog
	bind:open={pickerOpen}
	title="Pilih Produk"
	{rows}
	keyField="idProduk"
	selectedKey={produk?.idProduk ?? ''}
	allowClear={false}
	columns={[
		{ key: 'produkId', label: 'Kode Produk' },
		{ key: 'namaProduk', label: 'Nama Produk' },
		{ key: 'satKecil', label: 'Satuan' },
		{ key: 'qtyAkhir', label: 'Qty Gudang Utama', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => (produk = r)}
/>
