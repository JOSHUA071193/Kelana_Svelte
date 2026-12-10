<script lang="ts">
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Check from '@lucide/svelte/icons/check';
	import Eye from '@lucide/svelte/icons/eye';
	import Printer from '@lucide/svelte/icons/printer';
	import Undo from '@lucide/svelte/icons/undo-2';
	import { formatNumber } from '$lib/format';
	import PinkFormDialog from '$lib/components/po-pink/pink-form-dialog.svelte';
	import { JENIS, jenisLabel, type PinkTab, type PoPink } from '$lib/types/po-pink';

	let { data } = $props();

	const isDraft = $derived(data.tab === 'po-pink');
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};

	/** tPraPurchaseOrder1 / tPraPurchaseOrder1_History grid1 (Cetak adds the numbers). */
	const columns = $derived<DataTableColumn[]>([
		{ key: 'tanggal', label: 'Tanggal', sortable: true, type: 'date' },
		...(isDraft
			? []
			: [
					{ key: 'orderId', label: 'Order#', sortable: true, filter: 'text' as const, hideable: false },
					{ key: 'reffPo', label: 'Reff PO', sortable: true, filter: 'text' as const }
				]),
		{ key: 'jenisTransaksi', label: 'Jenis P.O.', sortable: true, filter: 'select', filterOptions: JENIS, groupable: true },
		{ key: 'namaPrinsipal', label: 'Nama Prinsipal', sortable: true, filter: 'text', groupable: true },
		{ key: 'customerName', label: 'Nama Customer', sortable: true, filter: 'text' },
		{ key: 'totalPutih', label: 'Qty P.O. Putih', sortable: true, type: 'number', align: 'right' },
		{ key: 'totalPink', label: 'Qty P.O. Pink', sortable: true, type: 'number', align: 'right' }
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
	// `tab` is always set, never removed: a bare path would be sent back to the query this list was
	// last left with ($lib/grid-state).
	const switchTab = (tab: PinkTab) => go({ tab, pp: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	let formOpen = $state(false);
	let formMode = $state<'new' | 'edit'>('new');
	let ppAtOpen = $state<string | null>(null);
	/** A new request, once saved, becomes the selected one: the form switches to it. */
	$effect(() => {
		if (formOpen && formMode === 'new' && data.ppId && data.ppId !== ppAtOpen && data.selected) formMode = 'edit';
	});
	const formItem = $derived(formMode === 'edit' ? data.selected : null);
	function openNew() {
		formMode = 'new';
		ppAtOpen = data.ppId;
		formOpen = true;
	}
	async function openEdit(item: PoPink) {
		if (data.ppId !== item.id) await go({ pp: item.id });
		formMode = 'edit';
		formOpen = true;
	}

	let viewOpen = $state(false);
	async function openView(item: PoPink) {
		if (data.ppId !== item.id) await go({ pp: item.id });
		viewOpen = true;
	}
	const closeView = (open: boolean) => {
		if (!open && data.ppId) go({ pp: null });
	};
	let preview = $state<string | null>(null);
	const cetak = (item: PoPink, jenis: 'pink' | 'putih') => (preview = `/sales/po-pink/cetak/${item.id}?jenis=${jenis}`);

	type Action = 'remove' | 'proses' | 'batal';
	let target = $state<PoPink | null>(null);
	let pending = $state<Action>('proses');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: Action, item: PoPink) {
		pending = action;
		target = item;
		confirmOpen = true;
	}
	const CONFIRM: Record<Action, { title: string; label: string }> = {
		proses: { title: 'Apakah P.O Pink / Permintaan Impor Barang mau di Proses?', label: 'Proses' },
		remove: { title: 'Hapus PO Pink?', label: 'Hapus' },
		batal: { title: 'Batalkan PO Pink?', label: 'Batal PO Pink' }
	};
	const lineSum = (k: 'qtySo' | 'qtyAvailable' | 'qty') => data.lines.reduce((a, l) => a + l[k], 0);
</script>

<svelte:head>
	<title>PO Pink / Permintaan Impor Barang — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="PO Pink / Permintaan Impor Barang">
	{#snippet actions()}
		{#if isDraft}<Button onclick={openNew}><Plus /> Tambah PO Pink</Button>{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'po-pink', label: 'PO Pink' }, { id: 'cetak', label: 'Cetak PO Pink' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as PinkTab)}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		{isDraft ? 'PO Pink' : 'History'} <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari order, reff PO, prinsipal, customer..."
	>
		{#snippet row(item: PoPink)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isDraft ? openEdit(item) : openView(item))} class="cursor-default">
							<TableCell class="whitespace-nowrap">{tgl(item.tanggal)}</TableCell>
							{#if !isDraft}
								<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>
								<TableCell class="whitespace-nowrap">{item.reffPo}</TableCell>
							{/if}
							<TableCell>{jenisLabel(item.jenisTransaksi)}</TableCell>
							<TableCell>{item.namaPrinsipal}</TableCell>
							<TableCell class="max-w-[300px] truncate" title={item.customerName}>{item.customerName}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalPutih)}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.totalPink)}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('proses', item)}><Check /> Proses</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('remove', item)}><Trash /> Delete</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openView(item)}><Eye /> Lihat Detail</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item onSelect={() => cetak(item, 'pink')}><Printer /> Cetak PO Pink</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => cetak(item, 'putih')}><Printer /> Cetak PO Putih</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('batal', item)}><Undo /> Batal</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			PO Pink yang belum diproses. Klik kanan → Edit / Proses / Delete, atau klik dua kali untuk Edit.
		{:else}
			PO Pink yang sudah diproses. Klik kanan → Lihat Detail / Cetak PO Pink / Cetak PO Putih / Batal (selama belum dibuat PO oleh Purchase); klik dua kali untuk Lihat Detail.
		{/if}
	</p>
</div>

{#if isDraft}
	<PinkFormDialog bind:open={formOpen} item={formItem} lines={formItem ? data.lines : []} lookups={data.lookups} />
{/if}

<Dialog.Root bind:open={viewOpen} onOpenChange={closeView}>
	<Dialog.Content class="max-h-[92vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-[min(1100px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>PO Pink {data.selected?.orderId ?? ''}</Dialog.Title>
			<Dialog.Description>
				{#if data.selected}
					{jenisLabel(data.selected.jenisTransaksi)} · {data.selected.namaPrinsipal} · {data.selected.customerName} · {tgl(data.selected.tanggal)}{data.selected.reffPo
						? ` · PO ${data.selected.reffPo}`
						: ''}
				{/if}
			</Dialog.Description>
		</Dialog.Header>
		<div class="overflow-auto rounded-md border">
			<table class="w-full text-sm">
				<thead>
					<tr class="border-b text-left text-muted-foreground">
						<th class="px-3 py-2 font-medium">Kode Produk</th>
						<th class="px-3 py-2 font-medium">Nama Produk</th>
						<th class="px-3 py-2 font-medium">Satuan</th>
						<th class="px-3 py-2 text-right font-medium">Qty Sales</th>
						<th class="px-3 py-2 text-right font-medium">Qty P.O. Putih</th>
						<th class="px-3 py-2 text-right font-medium">Qty P.O. Pink</th>
					</tr>
				</thead>
				<tbody>
					{#each data.lines as l (l.id)}
						<tr class="border-b last:border-0">
							<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.stokId}</td>
							<td class="max-w-[380px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
							<td class="px-3 py-1.5">{l.satuan}</td>
							<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qtySo)}</td>
							<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qtyAvailable)}</td>
							<td class="px-3 py-1.5 text-right font-medium tabular-nums">{formatNumber(l.qty)}</td>
						</tr>
					{:else}
						<tr><td colspan="6" class="px-3 py-6 text-center text-muted-foreground">Tidak ada barang.</td></tr>
					{/each}
				</tbody>
				{#if data.lines.length}
					<tfoot>
						<tr class="bg-muted/40 font-medium">
							<td class="px-3 py-2" colspan="3">Total</td>
							<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineSum('qtySo'))}</td>
							<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineSum('qtyAvailable'))}</td>
							<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineSum('qty'))}</td>
						</tr>
					</tfoot>
				{/if}
			</table>
		</div>
		<Dialog.Footer>
			<Button
				variant="outline"
				onclick={() => {
					viewOpen = false;
					closeView(false);
				}}>Tutup</Button
			>
			{#if data.selected}
				{@const p = data.selected}
				<Button variant="outline" onclick={() => cetak(p, 'putih')}><Printer /> Cetak PO Putih</Button>
				<Button onclick={() => cetak(p, 'pink')}><Printer /> Cetak PO Pink</Button>
			{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<form
	bind:this={actionForm}
	method="POST"
	action={`?/${pending}`}
	class="hidden"
	use:enhance={() => {
		busy = true;
		const action = pending;
		return async ({ result }) => {
			busy = false;
			confirmOpen = false;
			if (result.type === 'success') {
				const orderId = (result.data as { orderId?: string })?.orderId;
				toast.success(action === 'proses' ? `PO Pink diproses. No. ${orderId}.` : action === 'batal' ? 'Sukses Batal PO Pink.' : 'PO Pink dihapus.');
				if (data.ppId === target?.id) await go({ pp: null });
				else await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="id" value={target?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={CONFIRM[pending].title}
	description={target
		? pending === 'proses'
			? `PO Pink ${target.namaPrinsipal} (${jenisLabel(target.jenisTransaksi)}, ${tgl(target.tanggal)}) diberi nomor dan pindah ke Cetak PO Pink.`
			: pending === 'batal'
				? `PO Pink ${target.orderId} kembali ke daftar PO Pink (belum diproses) dan bisa diedit lagi.`
				: `PO Pink ${target.namaPrinsipal} (${tgl(target.tanggal)}) beserta semua barangnya akan dihapus.`
		: ''}
	confirmLabel={CONFIRM[pending].label}
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => actionForm?.requestSubmit()}
/>

<PrintPreviewDialog bind:src={preview} title="PO Pink / Putih" />
