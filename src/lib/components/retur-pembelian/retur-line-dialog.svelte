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
	import { computeReturLine, type ReturProduk } from '$lib/types/retur-pembelian';

	/**
	 * One return line (tLBK2 createForm1): the product (Stok ID#) with its units and Stok Akhir in
	 * the return's warehouse, Qty (Besar) / Qty (Kecil), Harga Besar, and the live totals.
	 */
	let { open = $bindable(false), lbkId }: { open?: boolean; lbkId: string } = $props();

	let saving = $state(false);
	let produk = $state<ReturProduk | null>(null);
	let rows = $state<ReturProduk[]>([]);
	let loading = $state(false);
	let pickerOpen = $state(false);
	let qty1 = $state<number | null>(0);
	let qty3 = $state<number | null>(0);
	let hrgBesar = $state<number | null>(0);

	$effect(() => {
		if (!open) return;
		produk = null;
		qty1 = 0;
		qty3 = 0;
		hrgBesar = 0;
		load();
	});

	async function load() {
		loading = true;
		try {
			const res = await fetch(`/purchase/retur/lookup?kind=produk&lbk=${encodeURIComponent(lbkId)}`);
			if (!res.ok) throw new Error(String(res.status));
			rows = await res.json();
			if (rows.length === 0) toast.info('Tidak ada produk aktif untuk divisi dan prinsipal retur ini.');
		} catch {
			toast.error('Gagal memuat daftar produk.');
			rows = [];
		} finally {
			loading = false;
		}
	}

	const isi = $derived(produk ? Number(produk.isiBesar) || 1 : 1);
	const t = $derived(computeReturLine(qty1 ?? 0, qty3 ?? 0, hrgBesar ?? 0, isi));
	const stokAkhir = $derived(produk ? Number(produk.qtyAkhir) : 0);
	const overStock = $derived(produk !== null && t.qty > stokAkhir);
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
			<Dialog.Title>Tambah Item Retur</Dialog.Title>
			<Dialog.Description>Pilih produk lalu isi Qty yang dikembalikan ke supplier dan harganya.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/lineAdd"
			class="grid min-w-0 gap-5"
			use:enhance={({ cancel }) => {
				if (!produk) {
					toast.error('Stok ID# wajib dipilih.');
					cancel();
					return;
				}
				if (t.qty <= 0) {
					toast.error('Isi Qty (Besar) atau Qty (Kecil).');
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
			<input type="hidden" name="lbkId" value={lbkId} />
			<input type="hidden" name="idProduk" value={produk?.idProduk ?? ''} />

			<div class="grid gap-5 md:grid-cols-2">
				<section class="grid content-start gap-3">
					<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Produk</h3>
					<div class="grid min-w-0 gap-1.5">
						<Label>Stok ID# *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={loading || rows.length === 0} onclick={() => (pickerOpen = true)}>
							<span class="truncate">{produk ? `${produk.produkId} — ${produk.namaProduk}` : loading ? 'Memuat produk…' : 'Pilih produk…'}</span>
							{#if loading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
					<div class="grid gap-3 sm:grid-cols-3">
						{@render staticField('Sat Besar', produk?.satBesar ?? '')}
						{@render staticField('Isi Besar', produk ? formatNumber(isi) : '', true)}
						{@render staticField('Sat Kecil', produk?.satKecil ?? '')}
					</div>
					{@render staticField('Stok Akhir', produk ? produk.akhirText : '', true)}
				</section>
				<section class="grid content-start gap-3">
					<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Qty &amp; Harga</h3>
					<div class="grid gap-3 sm:grid-cols-2">
						<div class="grid min-w-0 gap-1.5">
							<Label for="lbk-q1">Qty (Besar)</Label>
							<MaskedNumberInput id="lbk-q1" name="qty1" bind:value={qty1} decimals={0} maxIntegerDigits={12} class="text-right" />
						</div>
						<div class="grid min-w-0 gap-1.5">
							<Label for="lbk-q3">Qty (Kecil)</Label>
							<MaskedNumberInput id="lbk-q3" name="qty3" bind:value={qty3} decimals={0} maxIntegerDigits={12} class="text-right" />
						</div>
						<div class="grid min-w-0 gap-1.5">
							<Label for="lbk-hb">Harga Besar *</Label>
							<MaskedNumberInput id="lbk-hb" name="hrgBesar" bind:value={hrgBesar} decimals={2} maxIntegerDigits={12} class="text-right" />
						</div>
						{@render staticField('Harga Kecil', formatNumber(t.hrgKecil), true)}
					</div>
				</section>
			</div>
			<section class="grid gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Total</h3>
				<div class="grid gap-3 sm:grid-cols-4">
					{@render staticField('Total Qty', formatNumber(t.qty), true)}
					{@render staticField('Total Kotor', formatNumber(t.kotor), true)}
					{@render staticField('Total Potongan', formatNumber(t.pot), true)}
					{@render staticField('Total Netto', formatNumber(t.netto), true)}
				</div>
				{#if overStock}
					<p class="text-xs text-amber-600 dark:text-amber-400">Total Qty melebihi Stok Akhir di gudang ini ({formatNumber(stokAkhir)}).</p>
				{/if}
			</section>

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
	title="Daftar Produk"
	{rows}
	keyField="idProduk"
	selectedKey={produk?.idProduk ?? ''}
	allowClear={false}
	columns={[
		{ key: 'produkId', label: 'Stok ID#' },
		{ key: 'namaProduk', label: 'Nama Produk' },
		{ key: 'satKecil', label: 'Sat Kecil' },
		{ key: 'hrgText', label: 'Harga Beli', class: 'text-right tabular-nums' },
		{ key: 'akhirText', label: 'Stok Akhir', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => {
		if (!r) return;
		produk = r;
		// Harga Beli is per Sat Kecil; the form's price is per Sat Besar.
		hrgBesar = Math.round(Number(r.hargaBeli) * (Number(r.isiBesar) || 1) * 100) / 100;
	}}
/>
