<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import DateField from '$lib/components/shared/date-field.svelte';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import { formatNumber } from '$lib/format';
	import { todayIso } from '$lib/field-format';
	import { PIB_DEFAULT_BAYAR, PUNGUTAN, totalPabean, type Pib, type PibItem, type PibPo, type PungutanKey } from '$lib/types/pib';

	/**
	 * tAP_PIB1 createForm1 / editForm1 (GENERAL, JENIS PUNGUTAN, STATUS DIBAYARKAN) and — once the
	 * PIB exists — its DETAIL ITEM (tAP_PIB2), the LBM lines it covers.
	 */
	let { open = $bindable(false), item, items }: { open?: boolean; item: Pib | null; items: PibItem[] } = $props();

	const creating = $derived(item === null);
	let saving = $state(false);
	const blankLevies = () => Object.fromEntries(PUNGUTAN.map((p) => [p.key, { persen: 0, bayar: PIB_DEFAULT_BAYAR }])) as Record<PungutanKey, { persen: number | null; bayar: number | null }>;
	let f = $state({
		po: null as PibPo | null,
		tglPib: '',
		rateRp: 1 as number | null,
		totalOrder: 0 as number | null,
		totalAssuransi: 0 as number | null,
		totalFreight: 0 as number | null,
		levies: blankLevies()
	});

	let seededFor = $state<string | null | undefined>(undefined);
	$effect(() => {
		if (!open) {
			seededFor = undefined;
			return;
		}
		const key = item?.id ?? null;
		if (seededFor === key) return;
		// The new PIB, once saved, is the same record: keep what was typed.
		const keep = seededFor === null && key !== null;
		seededFor = key;
		if (keep) return;
		f = {
			po: null,
			tglPib: item?.tglPib ?? todayIso(),
			rateRp: item?.rateRp ?? 1,
			totalOrder: item?.totalOrder ?? 0,
			totalAssuransi: item?.totalAssuransi ?? 0,
			totalFreight: item?.totalFreight ?? 0,
			levies: item
				? (Object.fromEntries(PUNGUTAN.map((p) => [p.key, { persen: item.levies[p.key].persen, bayar: item.levies[p.key].bayar }])) as ReturnType<typeof blankLevies>)
				: blankLevies()
		};
	});

	const currId = $derived(item ? item.currId : (f.po?.currId ?? ''));
	const pabean = $derived(totalPabean(f.totalOrder ?? 0, f.totalAssuransi ?? 0, f.totalFreight ?? 0));
	const itemsNetto = $derived(items.reduce((a, d) => a + d.netto, 0));

	/* --- P.O lookup ---------------------------------------------------------------------------- */
	let poOpen = $state(false);
	let poRows = $state<PibPo[]>([]);
	let busy = $state(false);
	async function openPo() {
		busy = true;
		try {
			const res = await fetch('/purchase/pib/lookup');
			if (!res.ok) throw new Error(String(res.status));
			poRows = ((await res.json()) as PibPo[]).map((r) => ({ ...r, tgl: r.tgl.split('-').reverse().join('-') }));
			if (poRows.length === 0) toast.info('Tidak ada P.O valuta asing yang sudah diterima dan belum punya PIB.');
			else poOpen = true;
		} catch {
			toast.error('Gagal memuat daftar purchase order.');
		} finally {
			busy = false;
		}
	}
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1100px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah PIB Import' : `PIB ${item?.pibNo} — ${item?.namaSupplier}`}</Dialog.Title>
			<Dialog.Description>
				{creating ? 'Pilih P.O valuta asing yang sudah diterima (LBM). Detail item diambil dari LBM-nya saat disimpan.' : `P.O ${item?.orderId} · ${formatNumber(items.length)} item`}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/pibSave"
			use:enterToNext
			class="grid min-w-0 gap-5"
			use:enhance={({ cancel }) => {
				if (creating && !f.po) {
					toast.error('Purchase Order wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const id = (result.data as { pibId?: string })?.pibId;
						toast.success(creating ? 'PIB dibuat.' : 'PIB diperbarui.');
						const url = new URL(pageState.url);
						if (id) url.searchParams.set('pib', id);
						if (creating) url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="pibId" value={item?.id ?? ''} />
			<input type="hidden" name="purchaseOrderId1" value={f.po?.purchaseOrderId1 ?? ''} />

			<section class="grid min-w-0 gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">General</h3>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{#if creating}
						<div class="grid min-w-0 gap-1.5">
							<Label>PO ID *</Label>
							<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy} onclick={openPo}>
								<span class="truncate">{f.po ? f.po.orderId : 'Pilih P.O…'}</span>
								{#if busy}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
							</Button>
						</div>
					{:else}
						{@render staticField('No. PO', item?.orderId ?? '')}
					{/if}
					{@render staticField('Nama Supplier', item ? item.namaSupplier : (f.po?.namaSupplier ?? ''))}
					{@render staticField('Curr ID', currId)}
					<div class="grid min-w-0 gap-1.5">
						<Label for="pib-no">No. PIB *</Label>
						<Input id="pib-no" name="pibNo" value={item?.pibNo ?? ''} maxlength={50} required class="uppercase" />
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label for="pib-tgl">Tanggal PIB *</Label>
						<DateField id="pib-tgl" name="tglPib" bind:value={f.tglPib} required />
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label for="pib-rate">Rate Rp.</Label>
						<MaskedNumberInput id="pib-rate" name="rateRp" bind:value={f.rateRp} decimals={2} maxIntegerDigits={13} class="text-right" />
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label for="pib-order">Total Order *</Label>
						<MaskedNumberInput id="pib-order" name="totalOrder" bind:value={f.totalOrder} decimals={2} maxIntegerDigits={13} class="text-right" />
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label for="pib-ass">Total Assuransi *</Label>
						<MaskedNumberInput id="pib-ass" name="totalAssuransi" bind:value={f.totalAssuransi} decimals={2} maxIntegerDigits={13} class="text-right" />
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label for="pib-freight">Total Freight *</Label>
						<MaskedNumberInput id="pib-freight" name="totalFreight" bind:value={f.totalFreight} decimals={2} maxIntegerDigits={13} class="text-right" />
					</div>
					{@render staticField('Total Pabean', formatNumber(pabean), true)}
				</div>
			</section>

			<section class="grid min-w-0 gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Jenis Pungutan / Status Dibayarkan</h3>
				<div class="overflow-x-auto rounded-md border">
					<table class="w-full text-sm">
						<thead>
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Jenis Pungutan</th>
								<th class="w-48 px-3 py-2 text-right font-medium">% Pungutan</th>
								<th class="w-48 px-3 py-2 text-right font-medium">% Pembayaran</th>
							</tr>
						</thead>
						<tbody>
							{#each PUNGUTAN as p (p.key)}
								<tr class="border-b last:border-0">
									<td class="px-3 py-1.5 font-medium">{p.label}</td>
									<td class="px-3 py-1.5">
										<MaskedNumberInput name={`p_${p.key}`} bind:value={f.levies[p.key].persen} decimals={2} maxIntegerDigits={6} class="h-8 text-right" aria-label={`% ${p.label}`} />
									</td>
									<td class="px-3 py-1.5">
										<MaskedNumberInput name={`b_${p.key}`} bind:value={f.levies[p.key].bayar} decimals={2} maxIntegerDigits={6} class="h-8 text-right" aria-label={`% Pembayaran ${p.label}`} />
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>

			<div class="flex justify-end gap-2">
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={saving}>{creating ? 'Batal' : 'Tutup'}</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</div>
		</form>

		{#if item}
			<section class="grid min-w-0 gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Detail Item ({formatNumber(items.length)})</h3>
				{@render itemTable()}
			</section>
		{/if}
	</Dialog.Content>
</Dialog.Root>

{#snippet itemTable()}
	<div class="max-h-[40vh] overflow-auto rounded-md border">
		<table class="w-full text-sm">
			<thead class="sticky top-0 bg-background">
				<tr class="border-b text-left text-muted-foreground">
					<th class="px-3 py-2 font-medium">Stok ID#</th>
					<th class="px-3 py-2 font-medium">Nama Produk</th>
					<th class="px-3 py-2 text-right font-medium">Qty Beli</th>
					<th class="px-3 py-2 text-right font-medium">Harga Satuan</th>
					<th class="px-3 py-2 text-right font-medium">Total Netto</th>
				</tr>
			</thead>
			<tbody>
				{#each items as d (d.id)}
					<tr class="border-b last:border-0">
						<td class="px-3 py-1.5 font-medium whitespace-nowrap">{d.stokId}</td>
						<td class="px-3 py-1.5">{d.namaProduk}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.qty)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.hrg)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.netto)}</td>
					</tr>
				{:else}
					<tr><td colspan="5" class="px-3 py-6 text-center text-muted-foreground">Tidak ada item.</td></tr>
				{/each}
			</tbody>
			{#if items.length}
				<tfoot>
					<tr class="bg-muted/40 font-medium">
						<td class="px-3 py-2" colspan="4">Total</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(itemsNetto)}</td>
					</tr>
				</tfoot>
			{/if}
		</table>
	</div>
{/snippet}

<LookupPickerDialog
	bind:open={poOpen}
	title="Purchase Order Belum PIB"
	rows={poRows}
	keyField="purchaseOrderId1"
	selectedKey={f.po?.purchaseOrderId1 ?? ''}
	allowClear={false}
	columns={[
		{ key: 'supplierId', label: 'Supplier ID' },
		{ key: 'namaSupplier', label: 'Nama Supplier' },
		{ key: 'orderId', label: 'No. PO' },
		{ key: 'tgl', label: 'Tanggal' },
		{ key: 'currId', label: 'Curr' },
		{ key: 'nettoText', label: 'Total Netto', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.po = r;
		f.totalOrder = Number(r.totalNetto);
	}}
/>
