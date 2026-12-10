<script lang="ts">
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Send from '@lucide/svelte/icons/send';
	import Printer from '@lucide/svelte/icons/printer';
	import Coins from '@lucide/svelte/icons/coins';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import PoFormDialog from '$lib/components/purchase-order/po-form-dialog.svelte';
	import { KODE_PO, type PurchaseOrder } from '$lib/types/purchase-order';

	let { data } = $props();

	const isDraft = $derived(data.tab === 'draft');
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(m) - 1]}-${y}`;
	};
	const money = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

	/** tPurchaseOrder1 grid1; History (tPurchaseOrder1_History) adds Order# and Biaya Impor. */
	const columns = $derived<DataTableColumn[]>([
		...(isDraft ? [] : [{ key: 'orderId', label: 'Order#', sortable: true, filter: 'text' as const, hideable: false }]),
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'kodePo', label: 'Kode P.O.', sortable: true, filter: 'select', filterOptions: KODE_PO, groupable: true },
		{ key: 'orderReff', label: 'Reff P.O. Pink', sortable: true, filter: 'text' },
		...(isDraft ? [{ key: 'namaDivisi', label: 'Nama Divisi', sortable: true, filter: 'text' as const }] : []),
		{ key: 'namaPrinsipal', label: 'Nama Prinsipal', sortable: true, filter: 'text', groupable: true },
		{ key: 'currId', label: 'Currency', sortable: true, filter: 'text' },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' },
		{ key: 'totalQty', label: 'Total Qty', sortable: true, type: 'number', align: 'right' },
		{ key: 'totalKotor', label: 'Total Kotor', sortable: true, type: 'number', align: 'right' },
		{ key: 'totalPotongan', label: 'Total Potongan', sortable: true, type: 'number', align: 'right' },
		...(isDraft ? [] : [{ key: 'biayaImpor', label: 'Biaya Impor', sortable: true, type: 'number' as const, align: 'right' as const }]),
		{ key: 'totalNetto', label: 'Total Netto', sortable: true, type: 'number', align: 'right' }
	]);

	function go(params: Record<string, string | null>, reset: string[] = []) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		for (const k of reset) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}
	const selectPo = (id: string) => (data.poId === id ? undefined : go({ po: id }));
	// `tab` is always set, never removed: a bare path would be sent back to the query this list was
	// last left with ($lib/grid-state), i.e. to the History tab again.
	const switchTab = (tab: 'draft' | 'history') => go({ tab, po: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	/* --- Form (new / edit) -------------------------------------------------------------------- */
	let formOpen = $state(false);
	let formMode = $state<'new' | 'edit'>('new');
	let poAtOpen = $state<string | null>(null);
	/** A new P.O, once saved, becomes the selected one: the form switches to it (old a13). */
	$effect(() => {
		if (formOpen && formMode === 'new' && data.poId && data.poId !== poAtOpen && data.selected) formMode = 'edit';
	});
	const formItem = $derived(formMode === 'edit' ? data.selected : null);

	function openNew() {
		formMode = 'new';
		poAtOpen = data.poId;
		formOpen = true;
	}
	async function openEdit(item: PurchaseOrder) {
		if (data.poId !== item.id) await go({ po: item.id });
		formMode = 'edit';
		formOpen = true;
	}

	/* --- Delete / Proses ------------------------------------------------------------------------ */
	let target = $state<PurchaseOrder | null>(null);
	let deleteOpen = $state(false);
	let prosesOpen = $state(false);
	let busy = $state(false);
	let deleteForm = $state<HTMLFormElement>();
	let prosesForm = $state<HTMLFormElement>();
	const after = (ok: string, clearPo: boolean) => () => {
		busy = true;
		return async ({ result }: { result: import('@sveltejs/kit').ActionResult }) => {
			busy = false;
			deleteOpen = false;
			prosesOpen = false;
			if (result.type === 'success') {
				const orderId = (result.data as { orderId?: string })?.orderId;
				toast.success(orderId ? `${ok} No. P.O: ${orderId}.` : ok);
				if (clearPo && data.poId === target?.id) await go({ po: null });
				else await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	};

	/* --- History: Input Biaya Impor / Print PO --------------------------------------------------- */
	let biayaOpen = $state(false);
	let biaya = $state<number | null>(0);
	let biayaSaving = $state(false);
	function openBiaya(item: PurchaseOrder) {
		target = item;
		biaya = item.biayaImpor;
		biayaOpen = true;
	}
	let preview = $state<string | null>(null);
	const printPo = (item: PurchaseOrder) => (preview = `/purchase/generate-po/cetak/${item.id}`);

	const detailTotal = (k: 'qty' | 'kotor' | 'pot' | 'netto') => data.lines.reduce((a, l) => a + l[k], 0);
</script>

<svelte:head>
	<title>Generate Purchase Order — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Generate Purchase Order">
	{#snippet actions()}
		{#if isDraft}<Button onclick={openNew}><Plus /> Tambah P.O</Button>{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'draft', label: 'Purchase Order' }, { id: 'history', label: 'History Purchase Order' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as 'draft' | 'history')}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Purchase Order <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari order, reff PO Pink, kode, supplier, prinsipal, keterangan..."
	>
		{#snippet row(item: PurchaseOrder)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow
							{...props}
							onclick={() => selectPo(item.id)}
							ondblclick={() => (isDraft ? openEdit(item) : openBiaya(item))}
							data-state={data.poId === item.id ? 'selected' : undefined}
							class="cursor-default"
						>
							{#if !isDraft}<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>{/if}
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell>{item.kodePo}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							{#if isDraft}<TableCell>{item.namaDivisi}</TableCell>{/if}
							<TableCell class="max-w-[220px] truncate" title={item.namaPrinsipal}>{item.namaPrinsipal}</TableCell>
							<TableCell>{item.currId}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalQty)}</TableCell>
							<TableCell class="text-right tabular-nums">{money(item.totalKotor)}</TableCell>
							<TableCell class="text-right tabular-nums">{money(item.totalPotongan)}</TableCell>
							{#if !isDraft}<TableCell class="text-right tabular-nums">{money(item.biayaImpor)}</TableCell>{/if}
							<TableCell class="text-right font-medium tabular-nums">{money(item.totalNetto)}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item
							onSelect={() => {
								target = item;
								prosesOpen = true;
							}}><Send /> Proses Generate Purchase Order</ContextMenu.Item
						>
						<ContextMenu.Separator />
						<ContextMenu.Item
							class="text-destructive"
							onSelect={() => {
								target = item;
								deleteOpen = true;
							}}><Trash /> Delete</ContextMenu.Item
						>
					{:else}
						<ContextMenu.Item onSelect={() => openBiaya(item)}><Coins /> Input Biaya Impor</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => printPo(item)}><Printer /> Print PO</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			Hanya P.O buatan Anda yang belum diproses. Klik baris untuk melihat Detail; klik kanan → Edit / Proses Generate Purchase Order / Delete, atau klik dua kali untuk Edit.
		{:else}
			P.O buatan Anda yang sudah diproses. Klik baris untuk melihat Detail; klik kanan → Input Biaya Impor / Print PO, atau klik dua kali untuk Input Biaya Impor.
		{/if}
	</p>
</div>

<section class="mt-6">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Detail
		{#if data.selected}<span class="font-normal text-muted-foreground normal-case">— {data.selected.orderId !== '-' ? data.selected.orderId : data.selected.orderReff} · {data.selected.namaPrinsipal}</span>{/if}
	</h2>
	<div class="overflow-auto rounded-md border">
		<table class="w-full text-sm">
			<thead class="bg-background">
				<tr class="border-b text-left text-muted-foreground">
					<th class="px-3 py-2 font-medium">Produk ID#</th>
					<th class="px-3 py-2 font-medium">Nama Produk</th>
					<th class="px-3 py-2 text-right font-medium">Total Qty</th>
					<th class="px-3 py-2 font-medium">Satuan Kecil</th>
					<th class="px-3 py-2 text-right font-medium">Harga Satuan</th>
					<th class="px-3 py-2 text-right font-medium">Kotor</th>
					<th class="px-3 py-2 text-right font-medium">Potongan</th>
					<th class="px-3 py-2 text-right font-medium">Netto</th>
				</tr>
			</thead>
			<tbody>
				{#each data.lines as l (l.id)}
					<tr class="border-b last:border-0">
						<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.produkId}</td>
						<td class="max-w-[360px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
						<td class="px-3 py-1.5">{l.satKecil}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{money(l.hrg)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{money(l.kotor)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{money(l.pot)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{money(l.netto)}</td>
					</tr>
				{:else}
					<tr><td colspan="8" class="px-3 py-6 text-center text-muted-foreground">{data.poId ? 'Belum ada item.' : 'Pilih purchase order di atas.'}</td></tr>
				{/each}
			</tbody>
			{#if data.lines.length}
				<tfoot>
					<tr class="bg-muted/40 font-medium">
						<td class="px-3 py-2" colspan="2">Total</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('qty'))}</td>
						<td colspan="2"></td>
						<td class="px-3 py-2 text-right tabular-nums">{money(detailTotal('kotor'))}</td>
						<td class="px-3 py-2 text-right tabular-nums">{money(detailTotal('pot'))}</td>
						<td class="px-3 py-2 text-right tabular-nums">{money(detailTotal('netto'))}</td>
					</tr>
				</tfoot>
			{/if}
		</table>
	</div>
</section>

{#if isDraft}
	<PoFormDialog bind:open={formOpen} item={formItem} lines={formItem ? data.lines : []} />

	<form bind:this={deleteForm} method="POST" action="?/poDelete" class="hidden" use:enhance={after('Purchase order dihapus.', true)}>
		<input type="hidden" name="poId" value={target?.id ?? ''} />
	</form>
	<form bind:this={prosesForm} method="POST" action="?/poProses" class="hidden" use:enhance={after('Proses Dokumen ini berhasil.', true)}>
		<input type="hidden" name="poId" value={target?.id ?? ''} />
	</form>

	<ConfirmDialog
		bind:open={deleteOpen}
		title="Hapus purchase order?"
		description={target ? `P.O dari PO Pink ${target.orderReff} beserta semua itemnya akan dihapus. PO Pink-nya bisa dipakai lagi.` : ''}
		confirmLabel="Hapus"
		cancelLabel="Batal"
		loading={busy}
		onConfirm={() => deleteForm?.requestSubmit()}
	/>
	<ConfirmDialog
		bind:open={prosesOpen}
		title="Yakin mau diproses?"
		description={target
			? `P.O ${target.orderReff} (${target.namaPrinsipal}, netto ${money(target.totalNetto)}) diberi nomor dan pindah ke History. Setelah ini P.O tidak bisa diedit lagi.`
			: ''}
		confirmLabel="Proses"
		cancelLabel="Batal"
		loading={busy}
		onConfirm={() => prosesForm?.requestSubmit()}
	/>
{:else}
	<Dialog.Root bind:open={biayaOpen}>
		<Dialog.Content class="sm:max-w-sm">
			<Dialog.Header>
				<Dialog.Title>Input Biaya Impor</Dialog.Title>
				<Dialog.Description>{target?.orderId} · {target?.namaPrinsipal}</Dialog.Description>
			</Dialog.Header>
			<form
				method="POST"
				action="?/biayaImpor"
				class="grid gap-4"
				use:enhance={() => {
					biayaSaving = true;
					return async ({ result }) => {
						biayaSaving = false;
						if (result.type === 'success') {
							toast.success('Biaya impor disimpan.');
							biayaOpen = false;
							await invalidateAll();
						} else if (result.type === 'failure') {
							toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
						}
					};
				}}
			>
				<input type="hidden" name="poId" value={target?.id ?? ''} />
				<div class="grid gap-1.5">
					<Label for="po-biaya">Biaya Impor *</Label>
					<MaskedNumberInput id="po-biaya" name="biayaImpor" bind:value={biaya} decimals={2} maxIntegerDigits={12} class="text-right" />
				</div>
				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (biayaOpen = false)} disabled={biayaSaving}>Batal</Button>
					<Button type="submit" disabled={biayaSaving}>
						{#if biayaSaving}<LoaderCircle class="animate-spin" />{/if}
						Simpan
					</Button>
				</Dialog.Footer>
			</form>
		</Dialog.Content>
	</Dialog.Root>
{/if}

<PrintPreviewDialog bind:src={preview} title="Purchase Order" />
