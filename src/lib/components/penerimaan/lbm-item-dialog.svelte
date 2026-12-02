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
	import { computePoLine, DARI } from '$lib/types/purchase-order';
	import type { LbmPoItem } from '$lib/types/penerimaan';

	/**
	 * One receipt line (tLBM2 createForm1): GENERAL (the P.O line picked — "Item#"), QTY (Qty Belum
	 * Terima and the Qty received), HARGA and POTONGAN from the P.O line, and the live TOTAL.
	 */
	let { open = $bindable(false), lbmId }: { open?: boolean; lbmId: string } = $props();

	let saving = $state(false);
	let item = $state<LbmPoItem | null>(null);
	let rows = $state<LbmPoItem[]>([]);
	let loading = $state(false);
	let pickerOpen = $state(false);
	let qty = $state<number | null>(0);

	$effect(() => {
		if (!open) return;
		item = null;
		qty = 0;
		load();
	});

	async function load() {
		loading = true;
		try {
			const res = await fetch(`/purchase/penerimaan/lookup?kind=item&lbm=${encodeURIComponent(lbmId)}`);
			if (!res.ok) throw new Error(String(res.status));
			rows = await res.json();
			if (rows.length === 0) toast.info('Semua barang P.O ini sudah diterima.');
		} catch {
			toast.error('Gagal memuat item P.O.');
			rows = [];
		} finally {
			loading = false;
		}
	}

	const total = $derived(
		item ? { qty: qty ?? 0, ...computePoLine(qty ?? 0, Number(item.hrgKecil), Number(item.pot1), Number(item.pot2), item.pot2Netto) } : { qty: 0, kotor: 0, pot: 0, netto: 0 }
	);
	const dariLabel = (v: string) => DARI.find((o) => o.value === v)?.label ?? v;
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[92vh] grid-cols-1 overflow-y-auto sm:max-w-3xl">
		<Dialog.Header>
			<Dialog.Title>Tambah Item Penerimaan</Dialog.Title>
			<Dialog.Description>Pilih barang dari P.O lalu isi Qty yang diterima. Harga dan potongan mengikuti P.O.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/lineAdd"
			class="grid min-w-0 gap-5"
			use:enhance={({ cancel }) => {
				if (!item) {
					toast.error('Item P.O wajib dipilih.');
					cancel();
					return;
				}
				if ((qty ?? 0) <= 0) {
					toast.error('Nilai tidak boleh < 0.');
					cancel();
					return;
				}
				if ((qty ?? 0) > Number(item.qtySisa)) {
					toast.error('Penerimaan Barang > sisa PO.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success('Item ditambahkan.');
						open = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="lbmId" value={lbmId} />
			<input type="hidden" name="poLineId" value={item?.purchaseOrderId2 ?? ''} />

			<div class="grid gap-5 md:grid-cols-2">
				<div class="grid content-start gap-5">
					<section class="grid gap-3">
						<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">General</h3>
						<div class="grid min-w-0 gap-1.5">
							<Label>Item# *</Label>
							<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={loading || rows.length === 0} onclick={() => (pickerOpen = true)}>
								<span class="truncate">{item ? `${item.produkId} — ${item.namaProduk}` : loading ? 'Memuat item P.O…' : 'Pilih barang dari P.O…'}</span>
								{#if loading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
							</Button>
						</div>
						{@render staticField('Stok#', item?.produkId ?? '')}
						{@render staticField('Nama Produk', item?.namaProduk ?? '')}
						{@render staticField('Sat Kecil', item?.satKecil ?? '')}
					</section>
					<section class="grid gap-3">
						<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Qty</h3>
						<div class="grid gap-3 sm:grid-cols-2">
							{@render staticField('Qty Belum Terima', item ? item.sisaText : '', true)}
							<div class="grid min-w-0 gap-1.5">
								<Label for="lbm-qty">Qty (Kecil) *</Label>
								<MaskedNumberInput id="lbm-qty" name="qty3" bind:value={qty} decimals={0} maxIntegerDigits={12} class="text-right" />
							</div>
						</div>
					</section>
				</div>
				<div class="grid content-start gap-5">
					<section class="grid gap-3">
						<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Harga</h3>
						{@render staticField('Harga Kecil', item ? item.hrgText : '', true)}
					</section>
					<section class="grid gap-3">
						<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Potongan</h3>
						<div class="grid gap-3 sm:grid-cols-3">
							{@render staticField('% Pot-1', item ? formatNumber(Number(item.pot1)) : '', true)}
							{@render staticField('% Pot-2', item ? formatNumber(Number(item.pot2)) : '', true)}
							{@render staticField('Pot2 Dari', item ? dariLabel(item.pot2Netto) : '')}
						</div>
					</section>
					<section class="grid gap-3">
						<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Total</h3>
						<div class="grid gap-3 sm:grid-cols-2">
							{@render staticField('Total Qty', formatNumber(total.qty), true)}
							{@render staticField('Total Potongan', formatNumber(total.pot), true)}
							{@render staticField('Total Kotor', formatNumber(total.kotor), true)}
							{@render staticField('Total Netto', formatNumber(total.netto), true)}
						</div>
					</section>
				</div>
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
	title="Item P.O Belum Diterima"
	{rows}
	keyField="purchaseOrderId2"
	selectedKey={item?.purchaseOrderId2 ?? ''}
	allowClear={false}
	columns={[
		{ key: 'produkId', label: 'Stok#' },
		{ key: 'namaProduk', label: 'Nama Produk' },
		{ key: 'satKecil', label: 'Sat Kecil' },
		{ key: 'hrgText', label: 'Harga Kecil', class: 'text-right tabular-nums' },
		{ key: 'sisaText', label: 'Qty Belum Terima', class: 'text-right tabular-nums' },
		{ key: 'pot1', label: '% Pot-1', class: 'text-right tabular-nums' },
		{ key: 'pot2', label: '% Pot-2', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => {
		if (!r) return;
		item = r;
	}}
/>
