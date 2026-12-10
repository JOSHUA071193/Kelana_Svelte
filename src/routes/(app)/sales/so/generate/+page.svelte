<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Send from '@lucide/svelte/icons/send';
	import { formatNumber } from '$lib/format';
	import SoFormDialog from '$lib/components/sales-order/so-form-dialog.svelte';
	import { STATUS_ORDER, type SalesOrder } from '$lib/types/sales-order';

	let { data } = $props();

	const isDraft = $derived(data.tab === 'draft');
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(m) - 1]}-${y}`;
	};

	/** tSalesOrder1 grid1 (History adds the Order ID the process gave). */
	const columns = $derived<DataTableColumn[]>([
		...(isDraft ? [] : [{ key: 'orderId', label: 'Order ID#', sortable: true, filter: 'text' as const, hideable: false }]),
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'orderReff', label: 'Order Reff#', sortable: true, filter: 'text' },
		{ key: 'statusOrder', label: 'Status Order', sortable: true, filter: 'select', filterOptions: STATUS_ORDER },
		{ key: 'customerName', label: 'Customer Name', sortable: true, filter: 'text' },
		{ key: 'namaSalesman', label: 'Nama Salesman', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaGudang', label: 'Nama Gudang', sortable: true, filter: 'text', groupable: true },
		{ key: 'ppn', label: '% PPN', sortable: true, type: 'number', align: 'right' },
		{ key: 'pot', label: '% Pot', sortable: true, type: 'number', align: 'right' },
		{ key: 'totalQty', label: 'Total Qty', sortable: true, type: 'number', align: 'right' },
		{ key: 'totalKotor', label: 'Total Kotor', sortable: true, type: 'number', align: 'right' },
		{ key: 'totalPotongan', label: 'Total Potongan', sortable: true, type: 'number', align: 'right' },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' },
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
	const selectSo = (id: string) => (data.soId === id ? undefined : go({ so: id }));
	// `tab` is always set, never removed: a bare path would be sent back to the query this list was
	// last left with ($lib/grid-state), i.e. to the History tab again.
	const switchTab = (tab: 'draft' | 'history') => go({ tab, so: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	/* --- Form (new / edit) -------------------------------------------------------------------- */
	let formOpen = $state(false);
	let formMode = $state<'new' | 'edit'>('new');
	let soAtOpen = $state<string | null>(null);
	/** A new order, once saved, becomes the selected one: the form switches to it (old a13). */
	$effect(() => {
		if (formOpen && formMode === 'new' && data.soId && data.soId !== soAtOpen && data.selected) formMode = 'edit';
	});
	const formItem = $derived(formMode === 'edit' ? data.selected : null);

	function openNew() {
		formMode = 'new';
		soAtOpen = data.soId;
		formOpen = true;
	}
	async function openEdit(item: SalesOrder) {
		if (data.soId !== item.id) await go({ so: item.id });
		formMode = 'edit';
		formOpen = true;
	}

	/* --- Delete / Proses ------------------------------------------------------------------------ */
	let target = $state<SalesOrder | null>(null);
	let deleteOpen = $state(false);
	let prosesOpen = $state(false);
	let busy = $state(false);
	let deleteForm = $state<HTMLFormElement>();
	let prosesForm = $state<HTMLFormElement>();
	const after = (ok: string, clearSo: boolean) => () => {
		busy = true;
		return async ({ result }: { result: import('@sveltejs/kit').ActionResult }) => {
			busy = false;
			deleteOpen = false;
			prosesOpen = false;
			if (result.type === 'success') {
				const orderId = (result.data as { orderId?: string })?.orderId;
				toast.success(orderId ? `${ok} No. SO: ${orderId}.` : ok);
				if (clearSo && data.soId === target?.id) await go({ so: null });
				else await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	};

	const detailTotal = (k: 'qty' | 'kotor' | 'pot' | 'netto') => data.lines.reduce((a, l) => a + l[k], 0);
	const selectedRow = $derived(data.result.rows.find((r) => r.id === data.soId));
</script>

<svelte:head>
	<title>Generate Sales Order — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Generate Sales Order">
	{#snippet actions()}
		{#if isDraft}<Button onclick={openNew}><Plus /> Tambah SO</Button>{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'draft', label: 'Sales Order' }, { id: 'history', label: 'History Sales Order' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as 'draft' | 'history')}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		{isDraft ? 'Sales Order' : 'History Order'} <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari order, reff, customer, salesman, gudang, keterangan..."
	>
		{#snippet row(item: SalesOrder)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow
							{...props}
							onclick={() => selectSo(item.id)}
							ondblclick={() => isDraft && openEdit(item)}
							data-state={data.soId === item.id ? 'selected' : undefined}
							class="cursor-default"
						>
							{#if !isDraft}<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>{/if}
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell>{item.orderReff}</TableCell>
							<TableCell>{item.statusOrder}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={item.customerName}>{item.customerName}</TableCell>
							<TableCell>{item.namaSalesman}</TableCell>
							<TableCell>{item.namaGudang}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.ppn)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.pot)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalQty)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalKotor)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalPotongan)}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.totalNetto)}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				{#if isDraft}
					<ContextMenu.Content>
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item
							onSelect={() => {
								target = item;
								prosesOpen = true;
							}}><Send /> Proses Generate Surat Jalan</ContextMenu.Item
						>
						<ContextMenu.Separator />
						<ContextMenu.Item
							class="text-destructive"
							onSelect={() => {
								target = item;
								deleteOpen = true;
							}}><Trash /> Delete</ContextMenu.Item
						>
					</ContextMenu.Content>
				{/if}
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			Hanya SO buatan Anda yang belum diproses. Klik baris untuk melihat Detail Item; klik kanan → Edit / Proses Generate Surat Jalan / Delete, atau klik dua kali untuk Edit.
		{:else}
			SO yang sudah selesai diproses. Klik baris untuk melihat Detail Item.
		{/if}
	</p>
</div>

<section class="mt-6">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Detail Item
		{#if selectedRow}<span class="font-normal text-muted-foreground normal-case">— {selectedRow.customerName} · {tgl(selectedRow.tgl)}</span>{/if}
	</h2>
	<div class="overflow-auto rounded-md border">
		<table class="w-full text-sm">
			<thead class="bg-background">
				<tr class="border-b text-left text-muted-foreground">
					<th class="px-3 py-2 font-medium">Produk ID#</th>
					<th class="px-3 py-2 font-medium">Nama Produk</th>
					<th class="px-3 py-2 text-right font-medium">Total Qty</th>
					<th class="px-3 py-2 text-right font-medium">Harga Satuan</th>
					<th class="px-3 py-2 text-right font-medium">Kotor</th>
					<th class="px-3 py-2 text-right font-medium">Potongan</th>
					<th class="px-3 py-2 text-right font-medium">Netto</th>
					<th class="px-3 py-2 text-right font-medium">Saldo Gudang Utama</th>
				</tr>
			</thead>
			<tbody>
				{#each data.lines as l (l.id)}
					<tr class="border-b last:border-0">
						<td class="px-3 py-1.5 font-medium">{l.produkId}</td>
						<td class="max-w-[360px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.hrg)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.kotor)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.netto)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.sisaStokAkhir)}</td>
					</tr>
				{:else}
					<tr><td colspan="8" class="px-3 py-6 text-center text-muted-foreground">{data.soId ? 'Belum ada item.' : 'Pilih sales order di atas.'}</td></tr>
				{/each}
			</tbody>
			{#if data.lines.length}
				<tfoot>
					<tr class="bg-muted/40 font-medium">
						<td class="px-3 py-2" colspan="2">Total</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('qty'))}</td>
						<td></td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('kotor'))}</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('pot'))}</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('netto'))}</td>
						<td></td>
					</tr>
				</tfoot>
			{/if}
		</table>
	</div>
</section>

{#if isDraft}
	<SoFormDialog bind:open={formOpen} item={formItem} lines={formItem ? data.lines : []} lookups={data.lookups} ppn={data.ppn} />

	<form bind:this={deleteForm} method="POST" action="?/soDelete" class="hidden" use:enhance={after('Sales order dihapus.', true)}>
		<input type="hidden" name="soId" value={target?.id ?? ''} />
	</form>
	<form bind:this={prosesForm} method="POST" action="?/soProses" class="hidden" use:enhance={after('Proses Dokumen ini berhasil.', true)}>
		<input type="hidden" name="soId" value={target?.id ?? ''} />
	</form>

	<ConfirmDialog
		bind:open={deleteOpen}
		title="Hapus sales order?"
		description={target ? `SO ${target.customerName} (${tgl(target.tgl)}) beserta semua itemnya akan dihapus.` : ''}
		confirmLabel="Hapus"
		cancelLabel="Batal"
		loading={busy}
		onConfirm={() => deleteForm?.requestSubmit()}
	/>
	<ConfirmDialog
		bind:open={prosesOpen}
		title="Yakin mau diproses?"
		description={target
			? `SO ${target.customerName} (${tgl(target.tgl)}, netto ${formatNumber(target.totalNetto)}) diberi nomor dan diteruskan ke proses Surat Jalan. Setelah ini SO tidak bisa diedit lagi.`
			: ''}
		confirmLabel="Proses"
		cancelLabel="Batal"
		loading={busy}
		onConfirm={() => prosesForm?.requestSubmit()}
	/>
{/if}
