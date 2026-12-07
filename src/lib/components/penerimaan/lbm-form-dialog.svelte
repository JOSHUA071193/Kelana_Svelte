<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Textarea } from '$lib/components/ui/textarea';
	import { toast } from '$lib/components/ui/sonner';
	import DateField from '$lib/components/shared/date-field.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { formatNumber } from '$lib/format';
	import { todayIso } from '$lib/field-format';
	import LbmItemDialog from './lbm-item-dialog.svelte';
	import type { LbmPo, Option, Penerimaan, PenerimaanLine } from '$lib/types/penerimaan';

	/**
	 * The receipt form (tLBM1 createForm1 / editForm1) and — once it exists — its DETAIL. A new receipt
	 * takes Prinsipal, then one of its P.O's (number, supplier and the suggested warehouse come with
	 * it); like the old a13 action the form then stays open on it so items can be added.
	 */
	let {
		open = $bindable(false),
		item,
		lines,
		lookups
	}: { open?: boolean; item: Penerimaan | null; lines: PenerimaanLine[]; lookups: { prinsipal: Option[]; gudang: Option[] } } = $props();

	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({ tgl: '', prinsipalId: '', gudangId: '' });
	let po = $state<LbmPo | null>(null);

	/** The old `New` rule: today, Keterangan '-'. */
	let seededFor = $state<string | null | undefined>(undefined);
	$effect(() => {
		if (!open) {
			seededFor = undefined;
			return;
		}
		const key = item?.id ?? null;
		if (seededFor === key) return;
		seededFor = key;
		po = null;
		f = { tgl: item?.tgl ?? todayIso(), prinsipalId: item?.prinsipalId ?? '', gudangId: item?.gudangId ?? lookups.gudang[0]?.value ?? '' };
	});

	const label = (opts: Option[], v: string) => opts.find((o) => o.value === v)?.label ?? 'Pilih…';

	/* --- Purchase Order lookup ------------------------------------------------------------------ */
	let poOpen = $state(false);
	let poRows = $state<LbmPo[]>([]);
	let poLoading = $state(false);
	async function openPo() {
		if (!f.prinsipalId) {
			toast.error('Pilih prinsipal dulu.');
			return;
		}
		poLoading = true;
		try {
			const res = await fetch(`/purchase/penerimaan/lookup?kind=po&prinsipal=${encodeURIComponent(f.prinsipalId)}`);
			if (!res.ok) throw new Error(String(res.status));
			poRows = ((await res.json()) as LbmPo[]).map((r) => ({ ...r, tgl: r.tgl.split('-').reverse().join('-') }));
			if (poRows.length === 0) toast.info('Prinsipal ini tidak punya P.O yang masih menunggu penerimaan.');
			else poOpen = true;
		} catch {
			toast.error('Gagal memuat daftar purchase order.');
		} finally {
			poLoading = false;
		}
	}
	function pickPrinsipal(v: string) {
		if (v === f.prinsipalId) return;
		f.prinsipalId = v;
		po = null;
	}

	/* --- Lines ---------------------------------------------------------------------------------- */
	let itemOpen = $state(false);
	let removing = $state<PenerimaanLine | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();
	const sum = (k: 'qty' | 'kotor' | 'pot' | 'netto') => lines.reduce((a, l) => a + l[k], 0);
	const tglText = (iso: string) => iso.split('-').reverse().join('-');
</script>

{#snippet staticField(label: string, value: string)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm" title={value}>{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Penerimaan Barang' : `Penerimaan Barang — P.O ${item?.orderReff}`}</Dialog.Title>
			<Dialog.Description>
				{creating ? 'Simpan dulu header penerimaan, lalu tambahkan item dari P.O.' : `${item?.namaSupplier} · ${formatNumber(lines.length)} item`}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/lbmSave"
			use:enterToNext
			class="grid min-w-0 gap-5"
			use:enhance={({ cancel }) => {
				if (creating && !po) {
					toast.error('Purchase Order wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const id = (result.data as { lbmId?: string })?.lbmId;
						toast.success(creating ? 'Penerimaan dibuat. Silakan tambah item.' : 'Penerimaan diperbarui.');
						const url = new URL(pageState.url);
						if (id) url.searchParams.set('lbm', id);
						if (creating) url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="lbmId" value={item?.id ?? ''} />
			<input type="hidden" name="prinsipalId" value={f.prinsipalId} />
			<input type="hidden" name="purchaseOrderId1" value={po?.purchaseOrderId1 ?? ''} />
			<input type="hidden" name="gudangId" value={f.gudangId} />
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				<div class="grid min-w-0 gap-1.5">
					<Label for="lbm-tgl">Tanggal *</Label>
					{#if creating}
						<DateField id="lbm-tgl" name="tgl" bind:value={f.tgl} required />
					{:else}
						<div class="rounded-md border bg-muted px-3 py-2 text-sm">{tglText(f.tgl)}</div>
					{/if}
				</div>
				{#if creating}
					<div class="grid min-w-0 gap-1.5">
						<Label for="lbm-prinsipal">Prinsipal ID# *</Label>
						<Select.Root type="single" value={f.prinsipalId} onValueChange={pickPrinsipal}>
							<Select.Trigger id="lbm-prinsipal" class="w-full min-w-0"><span class="truncate">{label(lookups.prinsipal, f.prinsipalId)}</span></Select.Trigger>
							<Select.Content>
								{#each lookups.prinsipal as o (o.value)}<Select.Item value={o.value} label={`${o.value} — ${o.label}`} />{/each}
							</Select.Content>
						</Select.Root>
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label>Purchase Order ID# *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={poLoading} onclick={openPo}>
							<span class="truncate">{po ? po.orderId : 'Pilih P.O…'}</span>
							{#if poLoading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
					{@render staticField('Nama Supplier', po?.namaSupplier ?? '')}
					<div class="grid min-w-0 gap-1.5">
						<Label for="lbm-gudang">Untuk Gudang *</Label>
						<Select.Root type="single" value={f.gudangId} onValueChange={(v) => (f.gudangId = v)}>
							<Select.Trigger id="lbm-gudang" class="w-full min-w-0"><span class="truncate">{label(lookups.gudang, f.gudangId)}</span></Select.Trigger>
							<Select.Content>
								{#each lookups.gudang as o (o.value)}<Select.Item value={o.value} label={`${o.value} — ${o.label}`} />{/each}
							</Select.Content>
						</Select.Root>
					</div>
				{:else}
					{@render staticField('Nama Prinsipal', item?.namaPrinsipal ?? '')}
					{@render staticField('Purchase Order ID#', item?.orderReff ?? '')}
					{@render staticField('Nama Supplier', item?.namaSupplier ?? '')}
					{@render staticField('Nama Gudang Tujuan', item?.namaGudang ?? '')}
				{/if}
				<div class="grid min-w-0 gap-1.5">
					<Label for="lbm-sj">No. Surat Jalan</Label>
					<Input id="lbm-sj" name="sjSupplier" value={item?.sjSupplier ?? ''} maxlength={25} class="uppercase" />
				</div>
				<div class="grid min-w-0 gap-1.5 sm:col-span-2 lg:col-span-3">
					<Label for="lbm-ket">Keterangan</Label>
					<Textarea id="lbm-ket" name="keterangan" value={item?.keterangan ?? '-'} maxlength={100} rows={2} class="uppercase" />
				</div>
			</div>
			<div class="flex justify-end gap-2">
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={saving}>{creating ? 'Batal' : 'Tutup'}</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					{creating ? 'Simpan & Tambah Item' : 'Simpan Header'}
				</Button>
			</div>
		</form>

		{#if item}
			<section class="grid min-w-0 gap-3">
				<div class="flex items-center justify-between gap-2 border-b pb-1.5">
					<h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Detail ({formatNumber(lines.length)})</h3>
					<Button size="sm" onclick={() => (itemOpen = true)}><Plus /> Tambah Item</Button>
				</div>
				<div class="max-h-[40vh] overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead class="sticky top-0 bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Stok#</th>
								<th class="px-3 py-2 font-medium">Nama Produk</th>
								<th class="px-3 py-2 font-medium">Sat Kecil</th>
								<th class="px-3 py-2 text-right font-medium">Total Qty</th>
								<th class="px-3 py-2 text-right font-medium">Harga</th>
								<th class="px-3 py-2 text-right font-medium">Total Kotor</th>
								<th class="px-3 py-2 text-right font-medium">% Pot-1</th>
								<th class="px-3 py-2 text-right font-medium">% Pot-2</th>
								<th class="px-3 py-2 text-right font-medium">Total Potongan</th>
								<th class="px-3 py-2 text-right font-medium">Total Netto</th>
							</tr>
						</thead>
						<tbody>
							{#each lines as l (l.id)}
								<ContextMenu.Root>
									<ContextMenu.Trigger>
										{#snippet child({ props })}
											<tr {...props} class="cursor-default border-b last:border-0 hover:bg-muted/50">
												<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.produkId}</td>
												<td class="max-w-[320px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
												<td class="px-3 py-1.5">{l.satKecil}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.hrg)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.kotor)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot1)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot2)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.netto)}</td>
											</tr>
										{/snippet}
									</ContextMenu.Trigger>
									<ContextMenu.Content>
										<ContextMenu.Item
											class="text-destructive"
											onSelect={() => {
												removing = l;
												confirmOpen = true;
											}}><Trash /> Delete</ContextMenu.Item
										>
									</ContextMenu.Content>
								</ContextMenu.Root>
							{:else}
								<tr><td colspan="10" class="px-3 py-6 text-center text-muted-foreground">Belum ada item. Klik Tambah Item.</td></tr>
							{/each}
						</tbody>
						{#if lines.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="3">Total</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('qty'))}</td>
									<td></td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('kotor'))}</td>
									<td colspan="2"></td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('pot'))}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('netto'))}</td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>
				<p class="text-xs text-muted-foreground">Item tidak bisa diedit; hapus (klik kanan → Delete) lalu tambah lagi bila Qty-nya salah.</p>
			</section>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<LookupPickerDialog
	bind:open={poOpen}
	title="Purchase Order Menunggu Penerimaan"
	rows={poRows}
	keyField="purchaseOrderId1"
	selectedKey={po?.purchaseOrderId1 ?? ''}
	allowClear={false}
	columns={[
		{ key: 'orderId', label: 'Order#' },
		{ key: 'tgl', label: 'Tanggal' },
		{ key: 'namaSupplier', label: 'Nama Supplier' },
		{ key: 'orderReff', label: 'Reff P.O. Pink' },
		{ key: 'currId', label: 'Curr' },
		{ key: 'totalNilai', label: 'Total Nilai', class: 'text-right tabular-nums' },
		{ key: 'tipePo', label: 'Tipe PO' },
		{ key: 'saranNamaGudang', label: 'Saran Gudang' }
	]}
	onSelect={(r) => {
		if (!r) return;
		po = r;
		if (r.saranGudangId && lookups.gudang.some((g) => g.value === r.saranGudangId)) f.gudangId = r.saranGudangId;
	}}
/>

{#if item}
	<LbmItemDialog bind:open={itemOpen} lbmId={item.id} />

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
					toast.success('Item dihapus.');
					await invalidateAll();
				} else if (result.type === 'failure') {
					toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
				}
			};
		}}
	>
		<input type="hidden" name="lbmId" value={item.id} />
		<input type="hidden" name="lineId" value={removing?.id ?? ''} />
	</form>

	<ConfirmDialog
		bind:open={confirmOpen}
		title="Hapus item?"
		description={removing ? `${removing.produkId} — ${removing.namaProduk} dihapus dari penerimaan ini.` : ''}
		confirmLabel="Hapus"
		cancelLabel="Batal"
		loading={removeLoading}
		onConfirm={() => removeForm?.requestSubmit()}
	/>
{/if}
