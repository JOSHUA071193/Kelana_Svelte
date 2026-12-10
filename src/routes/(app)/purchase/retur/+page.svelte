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
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Eye from '@lucide/svelte/icons/eye';
	import PackageMinus from '@lucide/svelte/icons/package-minus';
	import { formatNumber } from '$lib/format';
	import ReturFormDialog from '$lib/components/retur-pembelian/retur-form-dialog.svelte';
	import type { Retur, ReturTab } from '$lib/types/retur-pembelian';

	let { data } = $props();

	const isDraft = $derived(data.tab === 'draft');
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(m) - 1]}-${y}`;
	};

	/** tLBK1 grid1; History (tLBK1_History) adds the LBK ID# Approved gave. Totals added. */
	const columns = $derived<DataTableColumn[]>([
		...(isDraft ? [] : [{ key: 'orderId', label: 'LBK ID#', sortable: true, filter: 'text' as const, hideable: false }]),
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'orderReff', label: 'Reff. PO#', sortable: true, filter: 'text' },
		{ key: 'namaPrinsipal', label: 'Nama Prinsipal', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaSupplier', label: 'Nama Supplier', sortable: true, filter: 'text', groupable: true },
		{ key: 'gudangId', label: 'Dikeluarkan Dari', sortable: true, filter: 'text', groupable: true },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' },
		{ key: 'totalQty', label: 'Total Qty', sortable: true, type: 'number', align: 'right' },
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
	// `tab` is always set, never removed: a bare path would be sent back to the query this list was
	// last left with ($lib/grid-state).
	const switchTab = (tab: ReturTab) => go({ tab, lbk: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	/* --- Form (new / edit) -------------------------------------------------------------------- */
	let formOpen = $state(false);
	let formMode = $state<'new' | 'edit'>('new');
	let lbkAtOpen = $state<string | null>(null);
	/** A new return, once saved, becomes the selected one: the form switches to it (old a13). */
	$effect(() => {
		if (formOpen && formMode === 'new' && data.lbkId && data.lbkId !== lbkAtOpen && data.selected) formMode = 'edit';
	});
	const formItem = $derived(formMode === 'edit' ? data.selected : null);
	function openNew() {
		formMode = 'new';
		lbkAtOpen = data.lbkId;
		formOpen = true;
	}
	async function openEdit(item: Retur) {
		if (data.lbkId !== item.id) await go({ lbk: item.id });
		formMode = 'edit';
		formOpen = true;
	}

	/** History: the return's lines in a popup. */
	let detailOpen = $state(false);
	async function openDetail(item: Retur) {
		if (data.lbkId !== item.id) await go({ lbk: item.id });
		detailOpen = true;
	}

	/* --- Delete / Approve ------------------------------------------------------------------------ */
	let target = $state<Retur | null>(null);
	let pending = $state<'lbkDelete' | 'lbkApprove'>('lbkApprove');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: 'lbkDelete' | 'lbkApprove', item: Retur) {
		pending = action;
		target = item;
		confirmOpen = true;
	}
	const sum = (k: 'qty' | 'kotor' | 'pot' | 'netto') => data.lines.reduce((a, l) => a + l[k], 0);
</script>

<svelte:head>
	<title>Pengeluaran Retur Pembelian — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Pengeluaran Retur Pembelian">
	{#snippet actions()}
		{#if isDraft}<Button onclick={openNew}><Plus /> Tambah Retur</Button>{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'draft', label: 'Pengeluaran Retur Pembelian' }, { id: 'history', label: 'History' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as ReturTab)}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Pengeluaran Retur Pembelian <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari no. LBK, no. P.O, prinsipal, supplier, gudang, keterangan..."
	>
		{#snippet row(item: Retur)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isDraft ? openEdit(item) : openDetail(item))} class="cursor-default">
							{#if !isDraft}<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>{/if}
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class={['whitespace-nowrap', isDraft && 'font-medium']}>{item.orderReff}</TableCell>
							<TableCell class="max-w-[200px] truncate" title={item.namaPrinsipal}>{item.namaPrinsipal}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.namaSupplier}>{item.namaSupplier}</TableCell>
							<TableCell class="whitespace-nowrap" title={item.namaGudang}>{item.gudangId}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalQty)}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.totalNetto)}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit / Detail Item</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('lbkApprove', item)}><PackageMinus /> Approved Dokumen Pengeluaran Retur Barang</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('lbkDelete', item)}><Trash /> Delete</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openDetail(item)}><Eye /> Lihat Detail</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			Retur yang belum di-approve. Klik kanan → Edit / Detail Item / Approved Dokumen / Delete, atau klik dua kali. Stok gudang baru berkurang setelah di-approve.
		{:else}
			Retur yang sudah di-approve. Klik kanan → Lihat Detail, atau klik dua kali.
		{/if}
	</p>
</div>

{#if isDraft}
	<ReturFormDialog bind:open={formOpen} item={formItem} lines={formItem ? data.lines : []} lookups={data.lookups} />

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
					toast.success(action === 'lbkApprove' ? `Proses Approved Dokumen ${orderId ?? ''} Berhasil.` : 'Retur dihapus.');
					if (data.lbkId === target?.id) await go({ lbk: null });
					else await invalidateAll();
				} else if (result.type === 'failure') {
					toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
				}
			};
		}}
	>
		<input type="hidden" name="lbkId" value={target?.id ?? ''} />
	</form>

	<ConfirmDialog
		bind:open={confirmOpen}
		title={pending === 'lbkApprove' ? 'Yakin mau diproses?' : 'Hapus retur?'}
		description={target
			? pending === 'lbkApprove'
				? `Retur P.O ${target.orderReff} (${target.namaSupplier}, ${formatNumber(target.totalQty)} qty, netto ${formatNumber(target.totalNetto)}) diberi nomor LBK, stok gudang ${target.gudangId} berkurang, lalu pindah ke History.`
				: `Retur P.O ${target.orderReff} beserta item-nya akan dihapus.`
			: ''}
		confirmLabel={pending === 'lbkApprove' ? 'Proses' : 'Hapus'}
		cancelLabel="Batal"
		loading={busy}
		onConfirm={() => actionForm?.requestSubmit()}
	/>
{:else}
	<Dialog.Root bind:open={detailOpen} onOpenChange={(o) => !o && go({ lbk: null })}>
		<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
			<Dialog.Header>
				<Dialog.Title>Retur Pembelian {data.selected?.orderId ?? ''}</Dialog.Title>
				<Dialog.Description>
					{#if data.selected}{data.selected.namaSupplier} · P.O {data.selected.orderReff} · {tgl(data.selected.tgl)} · dari {data.selected.gudangId} — {data.selected.namaGudang}{/if}
				</Dialog.Description>
			</Dialog.Header>
			<div class="max-h-[60vh] overflow-auto rounded-md border">
				<table class="w-full text-sm">
					<thead class="sticky top-0 bg-background">
						<tr class="border-b text-left text-muted-foreground">
							<th class="px-3 py-2 font-medium">Gudang#</th>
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
						{#each data.lines as l (l.id)}
							<tr class="border-b last:border-0">
								<td class="px-3 py-1.5">{l.gudangId}</td>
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
						{:else}
							<tr><td colspan="12" class="px-3 py-6 text-center text-muted-foreground">{data.selected ? 'Tidak ada item.' : 'Memuat…'}</td></tr>
						{/each}
					</tbody>
					{#if data.lines.length}
						<tfoot>
							<tr class="bg-muted/40 font-medium">
								<td class="px-3 py-2" colspan="7">Total</td>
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
			<Dialog.Footer>
				<Button variant="outline" onclick={() => (detailOpen = false)}>Tutup</Button>
			</Dialog.Footer>
		</Dialog.Content>
	</Dialog.Root>
{/if}
