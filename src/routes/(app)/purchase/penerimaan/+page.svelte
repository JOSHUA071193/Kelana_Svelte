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
	import Eye from '@lucide/svelte/icons/eye';
	import { toast } from '$lib/components/ui/sonner';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import PackageCheck from '@lucide/svelte/icons/package-check';
	import { formatNumber } from '$lib/format';
	import LbmFormDialog from '$lib/components/penerimaan/lbm-form-dialog.svelte';
	import type { LbmTab, Penerimaan } from '$lib/types/penerimaan';

	let { data } = $props();

	const isDraft = $derived(data.tab === 'draft');
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(m) - 1]}-${y}`;
	};

	/** tLBM1 grid1; History (tLBM1_History) adds the LBM ID# Approved gave, without No. Surat Jalan. */
	const columns = $derived<DataTableColumn[]>([
		...(isDraft ? [] : [{ key: 'orderId', label: 'LBM ID#', sortable: true, filter: 'text' as const, hideable: false }]),
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'orderReff', label: 'Purchase Order ID#', sortable: true, filter: 'text' },
		{ key: 'namaPrinsipal', label: 'Nama Prinsipal', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaSupplier', label: 'Nama Supplier', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaGudang', label: 'Nama Gudang Tujuan', sortable: true, filter: 'text', groupable: true },
		...(isDraft ? [{ key: 'sjSupplier', label: 'No. Surat Jalan', sortable: true, filter: 'text' as const }] : []),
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
	/** History: the receipt's lines open in a popup (`?lbm=` loads them). */
	let detailOpen = $state(false);
	async function openDetail(item: Penerimaan) {
		if (data.lbmId !== item.id) await go({ lbm: item.id });
		detailOpen = true;
	}
	// `tab` is always set, never removed: a bare path would be sent back to the query this list was
	// last left with ($lib/grid-state).
	const switchTab = (tab: LbmTab) => go({ tab, lbm: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	/* --- Form (new / edit) -------------------------------------------------------------------- */
	let formOpen = $state(false);
	let formMode = $state<'new' | 'edit'>('new');
	let lbmAtOpen = $state<string | null>(null);
	/** A new receipt, once saved, becomes the selected one: the form switches to it (old a13). */
	$effect(() => {
		if (formOpen && formMode === 'new' && data.lbmId && data.lbmId !== lbmAtOpen && data.selected) formMode = 'edit';
	});
	const formItem = $derived(formMode === 'edit' ? data.selected : null);
	function openNew() {
		formMode = 'new';
		lbmAtOpen = data.lbmId;
		formOpen = true;
	}
	async function openEdit(item: Penerimaan) {
		if (data.lbmId !== item.id) await go({ lbm: item.id });
		formMode = 'edit';
		formOpen = true;
	}

	/* --- Delete / Approve ------------------------------------------------------------------------ */
	let target = $state<Penerimaan | null>(null);
	let pending = $state<'lbmDelete' | 'lbmApprove'>('lbmApprove');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: 'lbmDelete' | 'lbmApprove', item: Penerimaan) {
		pending = action;
		target = item;
		confirmOpen = true;
	}

	const detailTotal = (k: 'qty' | 'kotor' | 'pot' | 'netto') => data.lines.reduce((a, l) => a + l[k], 0);
</script>

<svelte:head>
	<title>Penerimaan Pembelian Barang — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet staticField(label: string, value: string)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm" title={value}>{value || '-'}</div>
	</div>
{/snippet}

<PageHeader title="Penerimaan Pembelian Barang">
	{#snippet actions()}
		{#if isDraft}<Button onclick={openNew}><Plus /> Tambah Penerimaan</Button>{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'draft', label: 'Penerimaan Barang' }, { id: 'history', label: 'History' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as LbmTab)}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Penerimaan Barang <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari LBM, P.O, prinsipal, supplier, gudang, surat jalan..."
	>
		{#snippet row(item: Penerimaan)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isDraft ? openEdit(item) : openDetail(item))} class="cursor-default">
							{#if !isDraft}<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>{/if}
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.namaPrinsipal}>{item.namaPrinsipal}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.namaSupplier}>{item.namaSupplier}</TableCell>
							<TableCell>{item.namaGudang}</TableCell>
							{#if isDraft}<TableCell class="whitespace-nowrap">{item.sjSupplier}</TableCell>{/if}
							<TableCell class="max-w-[240px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('lbmApprove', item)}><PackageCheck /> Approved Dokumen Penerimaan Barang</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('lbmDelete', item)}><Trash /> Delete</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openDetail(item)}><Eye /> Lihat Detail</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			Penerimaan yang belum di-approve. Klik kanan → Edit / Approved Dokumen Penerimaan Barang / Delete, atau klik dua kali untuk Edit (item ada di form Edit).
		{:else}
			Penerimaan yang sudah di-approve (stok gudang sudah bertambah). Klik kanan → Lihat Detail, atau klik dua kali.
		{/if}
	</p>
</div>

{#if !isDraft}
	<!-- History: tLBM11_History, the approved receipt's lines, in a popup. -->
	<Dialog.Root bind:open={detailOpen} onOpenChange={(o) => !o && go({ lbm: null })}>
		<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
			<Dialog.Header>
				<Dialog.Title>Penerimaan Barang {data.selected?.orderId ?? ''}</Dialog.Title>
				<Dialog.Description>
					{#if data.selected}P.O {data.selected.orderReff} · {data.selected.namaSupplier} · {tgl(data.selected.tgl)} · {data.selected.namaGudang}{/if}
				</Dialog.Description>
			</Dialog.Header>
			{#if data.selected}
				{@const h = data.selected}
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render staticField('LBM ID#', h.orderId)}
					{@render staticField('Tanggal', tgl(h.tgl))}
					{@render staticField('Purchase Order ID#', h.orderReff)}
					{@render staticField('Nama Prinsipal', h.namaPrinsipal)}
					{@render staticField('Nama Supplier', h.namaSupplier)}
					{@render staticField('Nama Gudang Tujuan', h.namaGudang)}
					{@render staticField('No. Surat Jalan', h.sjSupplier)}
					{@render staticField('Keterangan', h.keterangan)}
				</div>
			{/if}
			<div class="max-h-[55vh] overflow-auto rounded-md border">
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
						{#each data.lines as l (l.id)}
							<tr class="border-b last:border-0">
								<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.produkId}</td>
								<td class="max-w-[360px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
								<td class="px-3 py-1.5">{l.satKecil}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.hrg)}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.kotor)}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot1)}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot2)}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot)}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.netto)}</td>
							</tr>
						{:else}
							<tr><td colspan="10" class="px-3 py-6 text-center text-muted-foreground">{data.selected ? 'Tidak ada item.' : 'Memuat…'}</td></tr>
						{/each}
					</tbody>
					{#if data.lines.length}
						<tfoot>
							<tr class="bg-muted/40 font-medium">
								<td class="px-3 py-2" colspan="3">Total</td>
								<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('qty'))}</td>
								<td></td>
								<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('kotor'))}</td>
								<td colspan="2"></td>
								<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('pot'))}</td>
								<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('netto'))}</td>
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

{#if isDraft}
	<LbmFormDialog bind:open={formOpen} item={formItem} lines={formItem ? data.lines : []} lookups={data.lookups} />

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
					toast.success(action === 'lbmApprove' ? `Proses Approved Dokumen ${orderId} Berhasil.` : 'Penerimaan dihapus.');
					if (data.lbmId === target?.id) await go({ lbm: null });
					else await invalidateAll();
				} else if (result.type === 'failure') {
					toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
				}
			};
		}}
	>
		<input type="hidden" name="lbmId" value={target?.id ?? ''} />
	</form>

	<ConfirmDialog
		bind:open={confirmOpen}
		title={pending === 'lbmApprove' ? 'Yakin mau diproses?' : 'Hapus penerimaan?'}
		description={target
			? pending === 'lbmApprove'
				? `Penerimaan P.O ${target.orderReff} (${formatNumber(target.totalQty)} qty) diberi nomor LBM, stok ${target.namaGudang} bertambah, dan pindah ke History. Setelah ini tidak bisa diedit lagi.`
				: `Penerimaan P.O ${target.orderReff} (${tgl(target.tgl)}) beserta semua itemnya akan dihapus.`
			: ''}
		confirmLabel={pending === 'lbmApprove' ? 'Proses' : 'Hapus'}
		cancelLabel="Batal"
		loading={busy}
		onConfirm={() => actionForm?.requestSubmit()}
	/>
{/if}
