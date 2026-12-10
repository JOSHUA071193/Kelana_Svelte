<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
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
	import Printer from '@lucide/svelte/icons/printer';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import TgFormDialog from './tg-form-dialog.svelte';
	import { TG_KIND, type TgKind, type TgLine, type TgLookups, type TgTab, type TgTotals, type TukarGuling } from '$lib/types/tukar-guling';
	import type { PaginatedResult } from '$lib/types';
	import type { MemberInfo } from '$lib/types/member';

	/**
	 * Tukar Guling Keluar / Masuk (Inventory28 / Inventory29, tKSM_TG0 form1 / form2) and Koreksi
	 * Stok (−) / (+) (Inventory22 / Inventory23, tKSM0 / tKSP0): the drafts tab with the form,
	 * "Approved Dokumen" and Delete, and the History tab with the view (and Print Form for tukar
	 * guling; koreksi has no printed form).
	 */
	let {
		data
	}: {
		data: {
			kind: TgKind;
			memberId: number;
			member: MemberInfo | null;
			tab: TgTab;
			lookups: TgLookups;
			result: PaginatedResult<TukarGuling> & { totals: TgTotals };
			tgId: string | null;
			selected: TukarGuling | null;
			lines: TgLine[];
		};
	} = $props();

	const meta = $derived(TG_KIND[data.kind]);
	const keluar = $derived(data.kind === 'keluar');
	const isDraft = $derived(data.tab === 'draft');
	const gudangCol = $derived(meta.gudangCol);
	const hasCustomer = $derived(meta.customer);
	const canPrint = $derived(meta.sj !== null);
	const noun = $derived(meta.noun);
	const approveLabel = $derived(hasCustomer ? meta.title : 'Koreksi Stok Barang');
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	/** dd-MMM-yyyy, as the old grid showed it. */
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.slice(0, 10).split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};
	const tglJam = (v: string) => (v ? `${tgl(v)} ${v.slice(11, 16)}` : '');

	/** grid1 of tKSM_TGK1 / tKSP_TGM1 / tKSM1 / tKSP1 (History adds the number and the approval time). */
	const columns = $derived<DataTableColumn[]>([
		...(isDraft ? [] : [{ key: 'orderId', label: 'Koreksi ID#', sortable: true, filter: 'text' as const, hideable: false }]),
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'orderReff', label: meta.reffLabel, sortable: true, filter: 'text' },
		...(hasCustomer ? [{ key: 'customerName', label: keluar ? 'Nama Customer' : 'Dari Customer', sortable: true, filter: 'text' as const }] : []),
		{ key: 'namaGudang', label: gudangCol, sortable: true, filter: 'text', groupable: true },
		...(keluar ? [{ key: 'namaEkspedisi', label: 'Nama Ekspedisi', sortable: true, filter: 'text' as const, groupable: true }] : []),
		{ key: 'totalItem', label: 'Total Item', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'totalQty', label: 'Total Qty', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' },
		...(isDraft ? [] : [{ key: 'tglProses', label: 'Tgl Proses', sortable: true, type: 'date' as const }])
	]);
	const loadExportRows = $derived(exportLoader<TukarGuling>(`${meta.path}/export`, () => pageState.url.search));

	function go(params: Record<string, string | null>, reset: string[] = []) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		for (const k of reset) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}
	const switchTab = (tab: TgTab) => go({ tab, tg: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	/* --- Form (drafts) ------------------------------------------------------------------------- */
	let formOpen = $state(false);
	let formMode = $state<'new' | 'edit'>('new');
	let idAtOpen = $state<string | null>(null);
	$effect(() => {
		if (formOpen && formMode === 'new' && data.tgId && data.tgId !== idAtOpen && data.selected) formMode = 'edit';
	});
	const formItem = $derived(formMode === 'edit' ? data.selected : null);
	function openNew() {
		formMode = 'new';
		idAtOpen = data.tgId;
		formOpen = true;
	}
	async function openEdit(item: TukarGuling) {
		if (data.tgId !== item.id) await go({ tg: item.id });
		formMode = 'edit';
		formOpen = true;
	}

	/* --- View (History) ------------------------------------------------------------------------ */
	let viewOpen = $state(false);
	async function openView(item: TukarGuling) {
		if (data.tgId !== item.id) await go({ tg: item.id });
		viewOpen = true;
	}
	const closeView = (open: boolean) => {
		if (!open && data.tgId) go({ tg: null });
	};

	/* --- Print Form ---------------------------------------------------------------------------- */
	let preview = $state<string | null>(null);
	const cetak = (item: TukarGuling) => (preview = `${meta.path}/cetak/${item.id}`);

	/* --- Delete / Approved ---------------------------------------------------------------------- */
	let target = $state<TukarGuling | null>(null);
	let pending = $state<'delete' | 'proses'>('proses');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: 'delete' | 'proses', item: TukarGuling) {
		pending = action;
		target = item;
		confirmOpen = true;
	}
	const lineSum = $derived(data.lines.reduce((a, l) => a + l.qty, 0));
</script>

<svelte:head>
	<title>{meta.title} — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet staticField(label: string, value: string)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm" title={value}>{value || '-'}</div>
	</div>
{/snippet}

<PageHeader title={meta.title}>
	{#snippet actions()}
		{#if isDraft}<Button onclick={openNew}><Plus /> Tambah {noun}</Button>{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'draft', label: meta.title }, { id: 'history', label: 'History' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as TgTab)}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		{isDraft ? meta.title : `History ${meta.title}`} <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		totals={data.result.totals}
		{loadExportRows}
		searchPlaceholder={hasCustomer ? 'Cari nomor, reff, customer, gudang, keterangan...' : 'Cari nomor, reff, gudang, keterangan...'}
	>
		{#snippet row(item: TukarGuling)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isDraft ? openEdit(item) : openView(item))} class="cursor-default">
							{#if !isDraft}<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>{/if}
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							{#if hasCustomer}<TableCell class="max-w-[260px] truncate" title={item.customerName}>{item.customerName}</TableCell>{/if}
							<TableCell class="whitespace-nowrap">{item.namaGudang}</TableCell>
							{#if keluar}<TableCell class="whitespace-nowrap">{item.namaEkspedisi}</TableCell>{/if}
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalItem)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalQty)}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
							{#if !isDraft}<TableCell class="whitespace-nowrap">{tglJam(item.tglProses)}</TableCell>{/if}
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('proses', item)}><Send /> Approved Dokumen {approveLabel}</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('delete', item)}><Trash /> Delete</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openView(item)}><Eye /> Lihat Detail</ContextMenu.Item>
						{#if canPrint}<ContextMenu.Item onSelect={() => cetak(item)}><Printer /> Print Form</ContextMenu.Item>{/if}
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			{noun} yang belum diproses. Klik kanan → Edit / Approved Dokumen / Delete, atau klik dua kali untuk Edit.
		{:else}
			{noun} yang sudah diproses. Klik kanan → Lihat Detail{canPrint ? ` atau Print Form (${meta.sj})` : ''}; klik dua kali untuk Lihat Detail.
		{/if}
	</p>
</div>

{#if isDraft}
	<TgFormDialog bind:open={formOpen} kind={data.kind} item={formItem} lines={formItem ? data.lines : []} lookups={data.lookups} />
{/if}

<Dialog.Root bind:open={viewOpen} onOpenChange={closeView}>
	<Dialog.Content class="max-h-[92vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-[min(1000px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{meta.title} {data.selected?.orderId ?? ''}</Dialog.Title>
			<Dialog.Description>{data.selected ? `${tgl(data.selected.tgl)} · ${hasCustomer ? data.selected.customerName : data.selected.namaGudang}` : ''}</Dialog.Description>
		</Dialog.Header>
		{#if data.selected}
			{@const m = data.selected}
			<div class="grid min-w-0 gap-4">
				<div class="grid gap-3 sm:grid-cols-3">
					{@render staticField(meta.reffLabel, m.orderReff)}
					{#if hasCustomer}{@render staticField(keluar ? 'Nama Customer' : 'Dari Customer', m.customerName)}{/if}
					{@render staticField(gudangCol, m.namaGudang)}
					{#if keluar}
						{@render staticField('Kontak Person', m.cp1)}
						{@render staticField('No HP', m.noHp)}
						{@render staticField('Nama Ekspedisi', m.namaEkspedisi)}
						{@render staticField('Alamat', m.alamat)}
					{/if}
					{@render staticField('Keterangan', m.keterangan)}
					{@render staticField('Tgl Proses', tglJam(m.tglProses))}
				</div>
				<div class="overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead>
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Stok ID#</th>
								<th class="px-3 py-2 font-medium">Nama Produk</th>
								<th class="px-3 py-2 font-medium">Sat Kecil</th>
								<th class="px-3 py-2 text-right font-medium">Total Qty</th>
							</tr>
						</thead>
						<tbody>
							{#each data.lines as l (l.id)}
								<tr class="border-b last:border-0">
									<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.produkId}</td>
									<td class="max-w-[420px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
									<td class="px-3 py-1.5">{l.satKecil}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
								</tr>
							{:else}
								<tr><td colspan="4" class="px-3 py-6 text-center text-muted-foreground">Tidak ada barang.</td></tr>
							{/each}
						</tbody>
						{#if data.lines.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="3">Total</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineSum)}</td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>
			</div>
		{/if}
		<Dialog.Footer>
			{#if data.selected && canPrint}
				{@const m = data.selected}
				<Button variant="outline" onclick={() => cetak(m)}><Printer /> Print Form</Button>
			{/if}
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
				const d = result.data as { orderId?: string };
				toast.success(action === 'proses' ? `Proses Approved Dokumen ${d.orderId} Berhasil` : `${noun} dihapus.`);
				if (data.tgId === target?.id) await go({ tg: null });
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
	title={pending === 'proses' ? 'Yakin mau diproses ?' : `Hapus ${noun.toLowerCase()}?`}
	description={target
		? pending === 'proses'
			? `${target.orderReff}: ${hasCustomer ? `${target.customerName}, ` : ''}${target.namaGudang}, ${formatNumber(target.totalItem)} item. Dokumen diberi nomor ${meta.prefix} dan tidak bisa diedit lagi.`
			: `${target.orderReff} (${tgl(target.tgl)}) beserta semua barangnya akan dihapus.`
		: ''}
	confirmLabel={pending === 'proses' ? 'Proses' : 'Hapus'}
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => actionForm?.requestSubmit()}
/>

<PrintPreviewDialog bind:src={preview} title="Print Form" />
