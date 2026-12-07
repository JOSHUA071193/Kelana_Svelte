<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import { Button } from '$lib/components/ui/button';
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
	import ReturLineDialog from './retur-line-dialog.svelte';
	import type { Option, Retur, ReturLine, ReturPo } from '$lib/types/retur-pembelian';

	/**
	 * The return form (tLBK1 createForm1 / editForm1) and — once it exists — its DETAIL. A new return
	 * takes Prinsipal, then one of its P.O's (number, supplier, divisi and the prinsipal's warehouse
	 * come with it); like the old a13 action the form then stays open on it so items can be added.
	 */
	let {
		open = $bindable(false),
		item,
		lines,
		lookups
	}: { open?: boolean; item: Retur | null; lines: ReturLine[]; lookups: { prinsipal: Option[]; divisi: Option[]; gudang: Option[] } } = $props();

	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({ tgl: '', prinsipalId: '', divisiId: '', gudangId: '' });
	let po = $state<ReturPo | null>(null);

	/** The old `New` rule: today, Keterangan '-', the member's first divisi. */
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
		f = { tgl: item?.tgl ?? todayIso(), prinsipalId: item?.prinsipalId ?? '', divisiId: item?.divisiId ?? lookups.divisi[0]?.value ?? '', gudangId: item?.gudangId ?? '' };
	});

	const label = (opts: Option[], v: string) => opts.find((o) => o.value === v)?.label ?? 'Pilih…';

	/* --- Purchase Order lookup ------------------------------------------------------------------ */
	let poOpen = $state(false);
	let poRows = $state<ReturPo[]>([]);
	let poLoading = $state(false);
	async function openPo() {
		if (!f.prinsipalId) {
			toast.error('Pilih prinsipal dulu.');
			return;
		}
		poLoading = true;
		try {
			const res = await fetch(`/purchase/retur/lookup?kind=po&prinsipal=${encodeURIComponent(f.prinsipalId)}`);
			if (!res.ok) throw new Error(String(res.status));
			poRows = ((await res.json()) as ReturPo[]).map((r) => ({ ...r, tgl: r.tgl.split('-').reverse().join('-') }));
			if (poRows.length === 0) toast.info('Prinsipal ini tidak punya P.O yang sudah diproses.');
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
	let lineOpen = $state(false);
	let removing = $state<ReturLine | null>(null);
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

{#snippet pick(id: string, title: string, opts: Option[], value: string, onChange: (v: string) => void)}
	<div class="grid min-w-0 gap-1.5">
		<Label for={id}>{title}</Label>
		<Select.Root type="single" {value} onValueChange={onChange}>
			<Select.Trigger {id} class="w-full min-w-0"><span class="truncate">{value ? `${value} — ${label(opts, value)}` : 'Pilih…'}</span></Select.Trigger>
			<Select.Content>
				{#each opts as o (o.value)}<Select.Item value={o.value} label={`${o.value} — ${o.label}`} />{/each}
			</Select.Content>
		</Select.Root>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Pengeluaran Retur Pembelian' : `Retur Pembelian — P.O ${item?.orderReff}`}</Dialog.Title>
			<Dialog.Description>
				{creating ? 'Simpan dulu header retur, lalu tambahkan item yang dikembalikan.' : `${item?.namaSupplier} · dari ${item?.gudangId} · ${formatNumber(lines.length)} item`}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/lbkSave"
			use:enterToNext
			class="grid min-w-0 gap-5"
			use:enhance={({ cancel }) => {
				if (creating && (!po || !f.gudangId || !f.divisiId)) {
					toast.error(!po ? 'Purchase Order wajib dipilih.' : !f.divisiId ? 'Divisi wajib dipilih.' : 'Gudang asal wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const id = (result.data as { lbkId?: string })?.lbkId;
						toast.success(creating ? 'Retur dibuat. Silakan tambah item.' : 'Retur diperbarui.');
						const url = new URL(pageState.url);
						if (id) url.searchParams.set('lbk', id);
						if (creating) url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="lbkId" value={item?.id ?? ''} />
			<input type="hidden" name="prinsipalId" value={f.prinsipalId} />
			<input type="hidden" name="purchaseOrderId1" value={po?.purchaseOrderId1 ?? ''} />
			<input type="hidden" name="divisiId" value={f.divisiId} />
			<input type="hidden" name="gudangId" value={f.gudangId} />
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				<div class="grid min-w-0 gap-1.5">
					<Label for="lbk-tgl">Tanggal *</Label>
					{#if creating}
						<DateField id="lbk-tgl" name="tgl" bind:value={f.tgl} required />
					{:else}
						<div class="rounded-md border bg-muted px-3 py-2 text-sm">{tglText(f.tgl)}</div>
					{/if}
				</div>
				{#if creating}
					{@render pick('lbk-prinsipal', 'Prinsipal ID# *', lookups.prinsipal, f.prinsipalId, pickPrinsipal)}
					<div class="grid min-w-0 gap-1.5">
						<Label>Purchase Order ID# *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={poLoading} onclick={openPo}>
							<span class="truncate">{po ? po.orderId : 'Pilih P.O…'}</span>
							{#if poLoading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
					{@render staticField('Nama Supplier', po ? `${po.namaSupplier} (${po.supplierId})` : '')}
					{@render pick('lbk-divisi', 'Divisi ID# *', lookups.divisi, f.divisiId, (v) => (f.divisiId = v))}
					{@render pick('lbk-gudang', 'Dikeluarkan Dari *', lookups.gudang, f.gudangId, (v) => (f.gudangId = v))}
				{:else}
					{@render staticField('Nama Prinsipal', item?.namaPrinsipal ?? '')}
					{@render staticField('Reff. PO#', item?.orderReff ?? '')}
					{@render staticField('Nama Supplier', item?.namaSupplier ?? '')}
					{@render staticField('Dikeluarkan Dari', item ? `${item.gudangId} — ${item.namaGudang}` : '')}
				{/if}
				<div class="grid min-w-0 gap-1.5 sm:col-span-2 lg:col-span-3">
					<Label for="lbk-ket">Keterangan</Label>
					<Textarea id="lbk-ket" name="keterangan" value={item?.keterangan ?? '-'} maxlength={100} rows={2} class="uppercase" />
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
					<Button size="sm" onclick={() => (lineOpen = true)}><Plus /> Tambah Item</Button>
				</div>
				<div class="max-h-[40vh] overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead class="sticky top-0 bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Stok ID#</th>
								<th class="px-3 py-2 font-medium">Nama Produk</th>
								<th class="px-3 py-2 font-medium">Sat Besar</th>
								<th class="px-3 py-2 text-right font-medium">Harga Besar</th>
								<th class="px-3 py-2 text-right font-medium">Isi Besar</th>
								<th class="px-3 py-2 font-medium">Sat Kecil</th>
								<th class="px-3 py-2 text-right font-medium">Total Qty</th>
								<th class="px-3 py-2 text-right font-medium">Harga</th>
								<th class="px-3 py-2 text-right font-medium">Total Kotor</th>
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
												<td class="max-w-[300px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
												<td class="px-3 py-1.5">{l.satBesar}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.hrgBesar)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.isiBesar)}</td>
												<td class="px-3 py-1.5">{l.satKecil}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.hrg)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.kotor)}</td>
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
								<tr><td colspan="11" class="px-3 py-6 text-center text-muted-foreground">Belum ada item. Klik Tambah Item.</td></tr>
							{/each}
						</tbody>
						{#if lines.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="6">Total</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('qty'))}</td>
									<td></td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('kotor'))}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('pot'))}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('netto'))}</td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>
				<p class="text-xs text-muted-foreground">Item tidak bisa diedit; hapus (klik kanan → Delete) lalu tambah lagi bila salah.</p>
			</section>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<LookupPickerDialog
	bind:open={poOpen}
	title="Purchase Order"
	rows={poRows}
	keyField="purchaseOrderId1"
	selectedKey={po?.purchaseOrderId1 ?? ''}
	allowClear={false}
	columns={[
		{ key: 'orderId', label: 'Order#' },
		{ key: 'tgl', label: 'Tanggal' },
		{ key: 'supplierId', label: 'Supplier ID' },
		{ key: 'namaSupplier', label: 'Nama Supplier' },
		{ key: 'orderReff', label: 'Reff P.O. Pink' },
		{ key: 'divisiId', label: 'Divisi' },
		{ key: 'keterangan', label: 'Keterangan' },
		{ key: 'currId', label: 'Curr' },
		{ key: 'totalNilai', label: 'Total Nilai', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => {
		if (!r) return;
		po = r;
		if (r.divisiId && lookups.divisi.some((d) => d.value === r.divisiId)) f.divisiId = r.divisiId;
		if (r.gudangId && lookups.gudang.some((g) => g.value === r.gudangId)) f.gudangId = r.gudangId;
	}}
/>

{#if item}
	<ReturLineDialog bind:open={lineOpen} lbkId={item.id} />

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
		<input type="hidden" name="lbkId" value={item.id} />
		<input type="hidden" name="lineId" value={removing?.id ?? ''} />
	</form>

	<ConfirmDialog
		bind:open={confirmOpen}
		title="Hapus item?"
		description={removing ? `${removing.produkId} — ${removing.namaProduk} dihapus dari retur ini.` : ''}
		confirmLabel="Hapus"
		cancelLabel="Batal"
		loading={removeLoading}
		onConfirm={() => removeForm?.requestSubmit()}
	/>
{/if}
