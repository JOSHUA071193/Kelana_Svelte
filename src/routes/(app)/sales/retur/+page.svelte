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
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Send from '@lucide/svelte/icons/send';
	import Eye from '@lucide/svelte/icons/eye';
	import { formatNumber } from '$lib/format';
	import ReturFormDialog from '$lib/components/retur/retur-form-dialog.svelte';
	import type { Retur } from '$lib/types/retur';

	let { data } = $props();

	const isRetur = $derived(data.tab === 'retur');
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};

	/** tSalesRetur1 / tSalesRetur1_History grid1 (History adds the number the process gave). */
	const columns = $derived<DataTableColumn[]>([
		...(isRetur ? [] : [{ key: 'orderId', label: 'Order#', sortable: true, filter: 'text' as const, hideable: false }]),
		{ key: 'namaDivisi', label: 'Divisi', sortable: true, filter: 'text', groupable: true },
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'orderReff', label: 'Order Reff#', sortable: true, filter: 'text' },
		{ key: 'customerId', label: 'Customer ID#', sortable: true, filter: 'text' },
		{ key: 'customerName', label: 'Nama Customer', sortable: true, filter: 'text' },
		{ key: 'salesmanId', label: 'Salesman ID#', sortable: true, filter: 'text' },
		{ key: 'namaSalesman', label: 'Nama Salesman', sortable: true, filter: 'text', groupable: true },
		{ key: 'currId', label: 'Curr. ID#', sortable: true, filter: 'text' },
		{ key: 'ppn', label: '% PPN', sortable: true, type: 'number', align: 'right' },
		{ key: 'pot', label: '% Pot', sortable: true, type: 'number', align: 'right' },
		{ key: 'totalNetto', label: 'Total Netto', sortable: true, type: 'number', align: 'right' },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' }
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
	const switchTab = (tab: 'retur' | 'history') => go({ tab, sj: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	/* --- Form -------------------------------------------------------------------------------- */
	let formOpen = $state(false);
	let formMode = $state<'new' | 'edit'>('new');
	let sjAtOpen = $state<string | null>(null);
	/** A new retur, once saved, becomes the selected one: the form switches to it (old a13). */
	$effect(() => {
		if (formOpen && formMode === 'new' && data.sjId && data.sjId !== sjAtOpen && data.selected) formMode = 'edit';
	});
	const formItem = $derived(formMode === 'edit' ? data.selected : null);
	function openNew() {
		formMode = 'new';
		sjAtOpen = data.sjId;
		formOpen = true;
	}
	async function openEdit(item: Retur) {
		if (data.sjId !== item.id) await go({ sj: item.id });
		formMode = 'edit';
		formOpen = true;
	}

	/* --- View (History) ------------------------------------------------------------------------ */
	let viewOpen = $state(false);
	async function openView(item: Retur) {
		if (data.sjId !== item.id) await go({ sj: item.id });
		viewOpen = true;
	}
	const closeView = (open: boolean) => {
		if (!open && data.sjId) go({ sj: null });
	};

	/* --- Delete / Proses ----------------------------------------------------------------------- */
	let target = $state<Retur | null>(null);
	let pending = $state<'returDelete' | 'returProses'>('returProses');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: 'returDelete' | 'returProses', item: Retur) {
		pending = action;
		target = item;
		confirmOpen = true;
	}
	const lineSum = (k: 'qty' | 'kotor' | 'pot' | 'netto') => data.lines.reduce((a, l) => a + l[k], 0);
</script>

<svelte:head>
	<title>Retur Penjualan — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<PageHeader title="Retur Penjualan">
	{#snippet actions()}
		{#if isRetur}<Button onclick={openNew}><Plus /> Tambah Retur</Button>{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'retur', label: 'Retur Penjualan' }, { id: 'history', label: 'History Retur Penjualan' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as 'retur' | 'history')}>{t.label}</button
		>
	{/each}
</div>

{#if isRetur && data.lookups.gudang.length === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Belum ada gudang dengan tipe <b>RETUR-BJ</b> yang aktif, jadi item retur belum bisa ditambahkan. Tambahkan dulu di Inventory › Master › Gudang.
	</div>
{/if}

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		{isRetur ? 'Retur Penjualan' : 'History Retur Penjualan'} <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari order, customer, salesman, keterangan..."
	>
		{#snippet row(item: Retur)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isRetur ? openEdit(item) : openView(item))} class="cursor-default">
							{#if !isRetur}<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>{/if}
							<TableCell class="whitespace-nowrap">{item.namaDivisi || item.divisiId}</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							<TableCell class="whitespace-nowrap">{item.customerId}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={item.customerName}>{item.customerName}</TableCell>
							<TableCell class="whitespace-nowrap">{item.salesmanId}</TableCell>
							<TableCell>{item.namaSalesman}</TableCell>
							<TableCell>{item.currId}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.ppn)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.pot)}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.totalNetto)}</TableCell>
							<TableCell class="max-w-[240px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isRetur}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('returProses', item)}><Send /> Proses Approved Dokumen</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('returDelete', item)}><Trash /> Delete</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openView(item)}><Eye /> Lihat Detail</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isRetur}
			Retur yang belum diproses. Klik kanan → Edit / Proses Approved Dokumen / Delete, atau klik dua kali untuk Edit.
		{:else}
			Retur yang sudah diproses (faktur retur sudah dibuat). Klik kanan → Lihat Detail, atau klik dua kali.
		{/if}
	</p>
</div>

{#if isRetur}
	<ReturFormDialog bind:open={formOpen} item={formItem} lines={formItem ? data.lines : []} lookups={data.lookups} />
{/if}

<Dialog.Root bind:open={viewOpen} onOpenChange={closeView}>
	<Dialog.Content class="max-h-[92vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>Retur {data.selected?.orderId ?? ''}</Dialog.Title>
			<Dialog.Description>{data.selected ? `${data.selected.customerName} · ${tgl(data.selected.tgl)} · SO ${data.selected.orderReff}` : ''}</Dialog.Description>
		</Dialog.Header>
		{#if data.selected}
			{@const r = data.selected}
			<div class="grid min-w-0 gap-4">
				<div class="grid gap-3 sm:grid-cols-3">
					{@render staticField('Divisi', r.namaDivisi || r.divisiId)}
					{@render staticField('Salesman', `${r.namaSalesman} (${r.salesmanId})`)}
					{@render staticField('Customer', `${r.customerName} (${r.customerId})`)}
					{@render staticField('% PPN', formatNumber(r.ppn), true)}
					{@render staticField('% Pot', formatNumber(r.pot), true)}
					{@render staticField('Keterangan', r.keterangan)}
				</div>
				<div class="overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead>
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Produk ID#</th>
								<th class="px-3 py-2 font-medium">Nama Produk</th>
								<th class="px-3 py-2 font-medium">Sat. Kecil</th>
								<th class="px-3 py-2 text-right font-medium">Total Qty</th>
								<th class="px-3 py-2 text-right font-medium">Harga Satuan</th>
								<th class="px-3 py-2 text-right font-medium">Total Kotor</th>
								<th class="px-3 py-2 text-right font-medium">Total Potongan</th>
								<th class="px-3 py-2 text-right font-medium">Total Netto</th>
								<th class="px-3 py-2 font-medium">Masuk Gudang#</th>
							</tr>
						</thead>
						<tbody>
							{#each data.lines as l (l.id)}
								<tr class="border-b last:border-0">
									<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.produkId}</td>
									<td class="max-w-[300px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
									<td class="px-3 py-1.5">{l.satKecil}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.hrg)}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.kotor)}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot)}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.netto)}</td>
									<td class="px-3 py-1.5 whitespace-nowrap">{l.gudangId}</td>
								</tr>
							{:else}
								<tr><td colspan="9" class="px-3 py-6 text-center text-muted-foreground">Tidak ada item.</td></tr>
							{/each}
						</tbody>
						{#if data.lines.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="3">Total</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineSum('qty'))}</td>
									<td></td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineSum('kotor'))}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineSum('pot'))}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineSum('netto'))}</td>
									<td></td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>
			</div>
		{/if}
		<Dialog.Footer>
			<Button
				variant="outline"
				onclick={() => {
					viewOpen = false;
					closeView(false);
				}}>Tutup</Button
			>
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
				const d = result.data as { orderId?: string; buktiId?: string };
				toast.success(action === 'returProses' ? `Proses dokumen ini berhasil. Retur ${d.orderId}, faktur retur ${d.buktiId}.` : 'Retur dihapus.');
				if (data.sjId === target?.id) await go({ sj: null });
				else await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="sjId" value={target?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={pending === 'returProses' ? 'Yakin mau diproses?' : 'Hapus retur?'}
	description={target
		? pending === 'returProses'
			? `Retur ${target.customerName} (${tgl(target.tgl)}, netto ${formatNumber(target.totalNetto)}) diberi nomor dan dibuatkan faktur retur. Setelah ini tidak bisa diedit lagi.`
			: `Retur ${target.customerName} (${tgl(target.tgl)}) beserta semua itemnya akan dihapus.`
		: ''}
	confirmLabel={pending === 'returProses' ? 'Proses' : 'Hapus'}
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => actionForm?.requestSubmit()}
/>
