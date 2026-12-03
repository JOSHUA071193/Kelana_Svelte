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
	import type { TgProduk } from '$lib/types/tukar-guling';

	/**
	 * One item (tKSM2 / tKSP2 createForm1): the product, its small unit, the stock left in the
	 * document's warehouse (Stok Akhir) and Qty (Kecil). Like the old form, a quantity above the stock
	 * is not refused; on Keluar it is flagged.
	 */
	let {
		open = $bindable(false),
		tgId,
		basePath,
		gudang,
		keluar
	}: { open?: boolean; tgId: string; basePath: string; gudang: string; keluar: boolean } = $props();

	let saving = $state(false);
	let produk = $state<TgProduk | null>(null);
	let all = $state<TgProduk[]>([]);
	/** The picker's rows (text only): the stock formatted. */
	const rows = $derived(all.map((r) => ({ idProduk: r.idProduk, produkId: r.produkId, namaProduk: r.namaProduk, satKecil: r.satKecil, stok: formatNumber(r.stokAkhir) })));
	let loading = $state(false);
	let pickerOpen = $state(false);
	let qty3 = $state<number | null>(0);

	$effect(() => {
		if (!open) return;
		produk = null;
		qty3 = 0;
		load();
	});

	async function load() {
		loading = true;
		try {
			const res = await fetch(`${basePath}/lookup?kind=produk&tg=${encodeURIComponent(tgId)}`);
			if (!res.ok) throw new Error(String(res.status));
			all = await res.json();
		} catch {
			toast.error('Gagal memuat daftar produk.');
			all = [];
		} finally {
			loading = false;
		}
	}
	const over = $derived(keluar && produk !== null && (qty3 ?? 0) > produk.stokAkhir);
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[92vh] grid-cols-1 overflow-y-auto sm:max-w-xl">
		<Dialog.Header>
			<Dialog.Title>Tambah Barang</Dialog.Title>
			<Dialog.Description>{keluar ? 'Dikeluarkan dari' : 'Masuk ke'} {gudang}.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/lineAdd"
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				if (!produk) {
					toast.error('Stok ID# wajib dipilih.');
					cancel();
					return;
				}
				if (!qty3 || qty3 <= 0) {
					toast.error('Qty (Kecil) tidak boleh 0 atau kurang.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success('Barang ditambahkan.');
						open = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={tgId} />
			<input type="hidden" name="idProduk" value={produk?.idProduk ?? ''} />
			<div class="grid min-w-0 gap-1.5">
				<Label>Stok ID# *</Label>
				<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={loading} onclick={() => (pickerOpen = true)}>
					<span class="truncate">{produk ? `${produk.produkId} — ${produk.namaProduk}` : loading ? 'Memuat produk…' : 'Pilih produk…'}</span>
					{#if loading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
				</Button>
			</div>
			{@render staticField('Nama Produk', produk?.namaProduk ?? '')}
			<div class="grid gap-3 sm:grid-cols-3">
				{@render staticField('Sat Kecil', produk?.satKecil ?? '')}
				{@render staticField('Stok Akhir', produk ? formatNumber(produk.stokAkhir) : '', true)}
				<div class="grid min-w-0 gap-1.5">
					<Label for="tl-qty3">Qty (Kecil) *</Label>
					<MaskedNumberInput id="tl-qty3" name="qty3" bind:value={qty3} decimals={0} maxIntegerDigits={12} class="text-right" />
				</div>
			</div>
			{#if over}
				<p class="text-xs text-amber-600">Qty melebihi stok akhir di gudang.</p>
			{/if}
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
		{ key: 'produkId', label: 'Produk#' },
		{ key: 'namaProduk', label: 'Nama Produk' },
		{ key: 'satKecil', label: 'Sat. Kecil' },
		{ key: 'stok', label: 'Stok Akhir', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => (produk = r ? (all.find((p) => p.idProduk === r.idProduk) ?? null) : null)}
/>
