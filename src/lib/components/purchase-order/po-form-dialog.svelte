<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { Textarea } from '$lib/components/ui/textarea';
	import { toast } from '$lib/components/ui/sonner';
	import DateField from '$lib/components/shared/date-field.svelte';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { formatNumber } from '$lib/format';
	import { todayIso } from '$lib/field-format';
	import PoLineDialog from './po-line-dialog.svelte';
	import { KODE_PO, type PoLine, type PoPinkOption, type PurchaseOrder } from '$lib/types/purchase-order';

	/**
	 * The Purchase Order form (tPurchaseOrder1 createForm1 / editForm1): GENERAL, OTHERS and — once
	 * the P.O exists — its DETAIL. A new P.O takes its supplier, prinsipal, currency and lines from
	 * the PO Pink picked; like the old a13 action the form then stays open on it.
	 */
	let { open = $bindable(false), item, lines }: { open?: boolean; item: PurchaseOrder | null; lines: PoLine[] } = $props();

	const creating = $derived(item === null);
	let saving = $state(false);

	let f = $state({ tgl: '', kodePo: '', ppn: 0 as number | null, pot: 0 as number | null });
	let pink = $state<PoPinkOption | null>(null);

	/** The old `New` rule: today, PPN 0, Pot 0, Keterangan '-'; Kode P.O. is left to pick. */
	let seededFor = $state<string | null | undefined>(undefined);
	$effect(() => {
		if (!open) {
			seededFor = undefined;
			return;
		}
		const key = item?.id ?? null;
		if (seededFor === key) return;
		seededFor = key;
		pink = null;
		f = { tgl: item?.tgl ?? todayIso(), kodePo: item?.kodePo ?? '', ppn: item?.ppn ?? 0, pot: item?.pot ?? 0 };
	});

	/* --- PO Pink lookup ------------------------------------------------------------------------- */
	let pinkOpen = $state(false);
	let pinkRows = $state<PoPinkOption[]>([]);
	let pinkLoading = $state(false);
	async function openPink() {
		pinkLoading = true;
		try {
			const res = await fetch('/purchase/generate-po/lookup');
			if (!res.ok) throw new Error(String(res.status));
			pinkRows = await res.json();
			pinkOpen = true;
		} catch {
			toast.error('Gagal memuat daftar PO Pink.');
		} finally {
			pinkLoading = false;
		}
	}
	const tglText = (iso: string) => iso.split('-').reverse().join('-');

	/* --- Lines ---------------------------------------------------------------------------------- */
	let lineOpen = $state(false);
	let lineEditing = $state<PoLine | null>(null);
	let removing = $state<PoLine | null>(null);
	let removeAll = $state(false);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();
	const sum = (k: 'qty' | 'kotor' | 'pot' | 'netto') => lines.reduce((a, l) => a + l[k], 0);
	function editLine(l: PoLine) {
		lineEditing = l;
		lineOpen = true;
	}
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Purchase Order' : `Purchase Order ${item?.orderReff ?? ''}`}</Dialog.Title>
			<Dialog.Description>
				{creating ? 'Pilih PO Pink — supplier, prinsipal dan barangnya ikut terisi.' : `${item?.namaPrinsipal} · ${formatNumber(lines.length)} item`}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/poSave"
			use:enterToNext
			class="grid min-w-0 gap-5"
			use:enhance={({ cancel }) => {
				if (!f.kodePo) {
					toast.error('Kode P.O. wajib dipilih.');
					cancel();
					return;
				}
				if (creating && !pink) {
					toast.error('Reff P.O. Pink wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const id = (result.data as { poId?: string })?.poId;
						toast.success(creating ? 'Purchase order dibuat dari PO Pink.' : 'Purchase order diperbarui.');
						const url = new URL(pageState.url);
						if (id) url.searchParams.set('po', id);
						if (creating) url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="poId" value={item?.id ?? ''} />
			<input type="hidden" name="praPoId" value={pink?.praPoId ?? ''} />
			<input type="hidden" name="kodePo" value={f.kodePo} />
			<div class="grid gap-5 lg:grid-cols-2">
				<section class="grid content-start gap-3">
					<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">General</h3>
					<div class="grid gap-3 sm:grid-cols-2">
						<div class="grid min-w-0 gap-1.5">
							<Label for="po-tgl">Tanggal *</Label>
							{#if creating}
								<DateField id="po-tgl" name="tgl" bind:value={f.tgl} required />
							{:else}
								<div class="rounded-md border bg-muted px-3 py-2 text-sm">{tglText(f.tgl)}</div>
							{/if}
						</div>
						<div class="grid min-w-0 gap-1.5">
							<Label>Kode P.O. *</Label>
							<div class="flex gap-1" role="radiogroup" aria-label="Kode P.O.">
								{#each KODE_PO as k (k.value)}
									<Button
										type="button"
										size="sm"
										role="radio"
										aria-checked={f.kodePo === k.value}
										variant={f.kodePo === k.value ? 'default' : 'outline'}
										class="flex-1"
										onclick={() => (f.kodePo = k.value)}>{k.label}</Button
									>
								{/each}
							</div>
						</div>
						<div class="grid min-w-0 gap-1.5 sm:col-span-2">
							<Label>Reff P.O. Pink *</Label>
							{#if creating}
								<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={pinkLoading} onclick={openPink}>
									<span class="truncate">{pink ? `${pink.orderId} — ${pink.customerName || pink.namaPrinsipal}` : 'Pilih PO Pink…'}</span>
									{#if pinkLoading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
								</Button>
							{:else}
								<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm">{item?.orderReff}</div>
							{/if}
						</div>
						{#if !creating}{@render staticField('Divisi', item?.namaDivisi ?? '')}{/if}
						{@render staticField('Supplier', creating ? (pink?.namaSupplier ?? '') : (item?.namaSupplier ?? ''))}
						{@render staticField('Prinsipal', creating ? (pink?.namaPrinsipal ?? '') : (item?.namaPrinsipal ?? ''))}
					</div>
				</section>
				<section class="grid content-start gap-3">
					<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Others</h3>
					<div class="grid gap-3 sm:grid-cols-3">
						<div class="grid min-w-0 gap-1.5">
							<Label for="po-ppn">% PPN</Label>
							<MaskedNumberInput id="po-ppn" name="ppn" bind:value={f.ppn} decimals={2} maxIntegerDigits={3} class="text-right" />
						</div>
						<div class="grid min-w-0 gap-1.5">
							<Label for="po-pot">% Pot. Khusus</Label>
							<MaskedNumberInput id="po-pot" name="pot" bind:value={f.pot} decimals={2} maxIntegerDigits={3} class="text-right" />
						</div>
						{@render staticField('Currency', creating ? (pink?.currId || 'RP') : (item?.currId ?? ''))}
						<div class="grid min-w-0 gap-1.5 sm:col-span-3">
							<Label for="po-ket">Keterangan *</Label>
							<Textarea id="po-ket" name="keterangan" value={item?.keterangan ?? '-'} maxlength={100} rows={2} class="uppercase" />
						</div>
					</div>
				</section>
			</div>
			<div class="flex justify-end gap-2">
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={saving}>{creating ? 'Batal' : 'Tutup'}</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					{creating ? 'Simpan' : 'Simpan Header'}
				</Button>
			</div>
		</form>

		{#if item}
			<section class="grid min-w-0 gap-3">
				<div class="flex items-center justify-between gap-2 border-b pb-1.5">
					<h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Detail ({formatNumber(lines.length)})</h3>
					<Button
						size="sm"
						variant="outline"
						class="text-destructive"
						disabled={lines.length === 0}
						onclick={() => {
							removeAll = true;
							removing = null;
							confirmOpen = true;
						}}><Trash /> Delete All</Button
					>
				</div>
				<div class="max-h-[40vh] overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead class="sticky top-0 bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Produk ID#</th>
								<th class="px-3 py-2 font-medium">Nama Produk</th>
								<th class="px-3 py-2 text-right font-medium">Total Qty</th>
								<th class="px-3 py-2 font-medium">Satuan</th>
								<th class="px-3 py-2 text-right font-medium">Harga Satuan</th>
								<th class="px-3 py-2 text-right font-medium">Kotor</th>
								<th class="px-3 py-2 text-right font-medium">Potongan</th>
								<th class="px-3 py-2 text-right font-medium">Netto</th>
							</tr>
						</thead>
						<tbody>
							{#each lines as l (l.id)}
								<ContextMenu.Root>
									<ContextMenu.Trigger>
										{#snippet child({ props })}
											<tr {...props} ondblclick={() => editLine(l)} class="cursor-default border-b last:border-0 hover:bg-muted/50">
												<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.produkId}</td>
												<td class="max-w-[320px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
												<td class="px-3 py-1.5">{l.satKecil}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.hrg)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.kotor)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.netto)}</td>
											</tr>
										{/snippet}
									</ContextMenu.Trigger>
									<ContextMenu.Content>
										<ContextMenu.Item onSelect={() => editLine(l)}><Pencil /> Edit Potongan</ContextMenu.Item>
										<ContextMenu.Item
											class="text-destructive"
											onSelect={() => {
												removeAll = false;
												removing = l;
												confirmOpen = true;
											}}><Trash /> Delete</ContextMenu.Item
										>
									</ContextMenu.Content>
								</ContextMenu.Root>
							{:else}
								<tr><td colspan="8" class="px-3 py-6 text-center text-muted-foreground">PO Pink ini tidak punya barang.</td></tr>
							{/each}
						</tbody>
						{#if lines.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="2">Total</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('qty'))}</td>
									<td colspan="2"></td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('kotor'))}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('pot'))}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('netto'))}</td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>
				<p class="text-xs text-muted-foreground">Barang dan Qty berasal dari PO Pink dan tidak bisa diubah. Klik kanan (atau klik dua kali) item → Edit Potongan / Delete.</p>
			</section>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<LookupPickerDialog
	bind:open={pinkOpen}
	title="List Purchase dari PO Pink"
	rows={pinkRows}
	keyField="praPoId"
	selectedKey={pink?.praPoId ?? ''}
	allowClear={false}
	columns={[
		{ key: 'tanggal', label: 'Tanggal' },
		{ key: 'orderId', label: 'Order#' },
		{ key: 'jenisTransaksi', label: 'Jenis P.O.' },
		{ key: 'customerName', label: 'Customer Name' },
		{ key: 'namaPrinsipal', label: 'Nama Prinsipal' },
		{ key: 'namaSupplier', label: 'Nama Supplier' },
		{ key: 'currId', label: 'Currency' }
	]}
	onSelect={(r) => (pink = r)}
/>

{#if item}
	<PoLineDialog bind:open={lineOpen} poId={item.id} line={lineEditing} />

	<form
		bind:this={removeForm}
		method="POST"
		action="?/lineDelete"
		class="hidden"
		use:enhance={() => {
			removeLoading = true;
			return async ({ result }) => {
				removeLoading = false;
				confirmOpen = false;
				if (result.type === 'success') {
					toast.success(removeAll ? 'Semua item dihapus.' : 'Item dihapus.');
					await invalidateAll();
				} else if (result.type === 'failure') {
					toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
				}
			};
		}}
	>
		<input type="hidden" name="poId" value={item.id} />
		<input type="hidden" name="lineId" value={removeAll ? '' : (removing?.id ?? '')} />
	</form>

	<ConfirmDialog
		bind:open={confirmOpen}
		title={removeAll ? 'Hapus semua item?' : 'Hapus item?'}
		description={removeAll
			? `Semua ${formatNumber(lines.length)} item P.O ini dihapus. Barang tidak bisa ditambah lagi karena berasal dari PO Pink.`
			: removing
				? `${removing.produkId} — ${removing.namaProduk} dihapus dari purchase order ini.`
				: ''}
		confirmLabel="Hapus"
		cancelLabel="Batal"
		loading={removeLoading}
		onConfirm={() => removeForm?.requestSubmit()}
	/>
{/if}
