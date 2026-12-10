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
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Check from '@lucide/svelte/icons/check';
	import Eye from '@lucide/svelte/icons/eye';
	import Printer from '@lucide/svelte/icons/printer';
	import { formatNumber } from '$lib/format';
	import KwFormDialog from '$lib/components/kwitansi/kw-form-dialog.svelte';
	import type { KwTab, Kwitansi } from '$lib/types/kwitansi';

	let { data } = $props();

	const TABS: { id: KwTab; label: string }[] = [
		{ id: 'uang-muka', label: 'Kwitansi - Uang Muka' },
		{ id: 'tagihan', label: 'Kwitansi - Tagihan Piutang' },
		{ id: 'cetak', label: 'Cetak Kwitansi' }
	];
	const isCetak = $derived(data.tab === 'cetak');
	const draftTab = $derived(data.tab === 'cetak' ? null : data.tab);

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};

	/** tKwitansi1 / tKwitansi1_Tagihan / tKwitansi1_History grid1. */
	const columns = $derived<DataTableColumn[]>([
		...(isCetak ? [{ key: 'buktiId', label: 'Bukti#', sortable: true, filter: 'text' as const, hideable: false }] : []),
		{ key: 'tgl', label: 'Tanggal Kwitansi', sortable: true, type: 'date' },
		...(isCetak ? [{ key: 'tipeKwitansi', label: 'Tipe Kwitansi', sortable: true, filter: 'text' as const, groupable: true }] : []),
		{ key: 'customerName', label: 'Nama Customer', sortable: true, filter: 'text' },
		{ key: 'namaPenerima', label: 'Nama Penerima', sortable: true, filter: 'text' },
		...(data.tab === 'uang-muka' ? [{ key: 'fakturId', label: 'Faktur ID', sortable: true, filter: 'text' as const }] : []),
		{ key: 'totalNetto', label: 'Total Nilai', sortable: true, type: 'number', align: 'right' },
		{ key: 'keterangan', label: 'Untuk Pembayaran', sortable: true, filter: 'text' }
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
	const switchTab = (tab: KwTab) => go({ tab, kw: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	/* --- Form (draft tabs) ------------------------------------------------------------------------ */
	let formOpen = $state(false);
	let formMode = $state<'new' | 'edit'>('new');
	let kwAtOpen = $state<string | null>(null);
	/** A new Tagihan, once saved, becomes the selected one: the form switches to it (old a13). */
	$effect(() => {
		if (formOpen && formMode === 'new' && data.kwId && data.kwId !== kwAtOpen && data.selected) formMode = 'edit';
	});
	const formItem = $derived(formMode === 'edit' ? data.selected : null);
	function openNew() {
		formMode = 'new';
		kwAtOpen = data.kwId;
		formOpen = true;
	}
	async function openEdit(item: Kwitansi) {
		if (data.kwId !== item.id) await go({ kw: item.id });
		formMode = 'edit';
		formOpen = true;
	}

	/* --- View (Cetak) ----------------------------------------------------------------------------- */
	let viewOpen = $state(false);
	async function openView(item: Kwitansi) {
		if (data.kwId !== item.id) await go({ kw: item.id });
		viewOpen = true;
	}
	/** The receipt is only in the URL while its view is open. */
	const onClose = (open: boolean) => {
		if (!open && data.kwId) go({ kw: null });
	};
	let preview = $state<string | null>(null);
	const cetak = (item: Kwitansi, form: 1 | 2) => (preview = `/sales/kwitansi/cetak/${item.id}?form=${form}`);

	/* --- Delete / Proses -------------------------------------------------------------------------- */
	let target = $state<Kwitansi | null>(null);
	let pending = $state<'kwDelete' | 'kwProses'>('kwProses');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: 'kwDelete' | 'kwProses', item: Kwitansi) {
		pending = action;
		target = item;
		confirmOpen = true;
	}
	const viewSum = $derived(data.lines.reduce((a, l) => a + l.totalNetto, 0));
</script>

<svelte:head>
	<title>Kwitansi Penjualan — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<PageHeader title="Kwitansi Penjualan">
	{#snippet actions()}
		{#if !isCetak}<Button onclick={openNew}><Plus /> Tambah Kwitansi</Button>{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 overflow-x-auto border-b">
	{#each TABS as t (t.id)}
		<button
			type="button"
			class={[
				'-mb-px border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap',
				data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
			]}
			onclick={() => switchTab(t.id)}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Daftar Kwitansi <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		totals={{ totalNetto: data.result.sum }}
		searchPlaceholder="Cari bukti, customer, penerima, faktur, keterangan..."
	>
		{#snippet row(item: Kwitansi)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isCetak ? openView(item) : openEdit(item))} class="cursor-default">
							{#if isCetak}<TableCell class="font-medium whitespace-nowrap">{item.buktiId}</TableCell>{/if}
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							{#if isCetak}<TableCell class="whitespace-nowrap">{item.tipeKwitansi}</TableCell>{/if}
							<TableCell class="max-w-[260px] truncate" title={item.customerName}>{item.customerName}</TableCell>
							<TableCell class="max-w-[240px] truncate" title={item.namaPenerima}>{item.namaPenerima}</TableCell>
							{#if data.tab === 'uang-muka'}<TableCell class="whitespace-nowrap">{item.fakturId}</TableCell>{/if}
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.totalNetto)}</TableCell>
							<TableCell class="max-w-[320px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isCetak}
						<ContextMenu.Item onSelect={() => openView(item)}><Eye /> Lihat Data</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item onSelect={() => cetak(item, 1)}><Printer /> Cetak Form 1</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => cetak(item, 2)}><Printer /> Cetak Form 2</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('kwProses', item)}><Check /> Proses</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('kwDelete', item)}><Trash /> Delete</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isCetak}
			Kwitansi yang sudah diproses. Klik kanan → Lihat Data / Cetak Form 1 (dengan rekening bank) / Cetak Form 2, atau klik dua kali untuk Lihat Data.
		{:else}
			Kwitansi yang belum diproses. Klik kanan → Edit / Proses / Delete, atau klik dua kali untuk Edit.
		{/if}
	</p>
</div>

{#if draftTab}
	<KwFormDialog bind:open={formOpen} tab={draftTab} item={formItem} lines={formItem ? data.lines : []} />
{/if}

<Dialog.Root bind:open={viewOpen} onOpenChange={onClose}>
	<Dialog.Content class="max-h-[92vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title>Kwitansi {data.selected?.buktiId ?? ''}</Dialog.Title>
			<Dialog.Description>{data.selected?.tipeKwitansi ?? ''}</Dialog.Description>
		</Dialog.Header>
		{#if data.selected}
			{@const k = data.selected}
			<div class="grid min-w-0 gap-4">
				<div class="grid gap-3 sm:grid-cols-2">
					{@render staticField('Kode Customer#', k.customerId)}
					{@render staticField('Nama Customer', k.customerName)}
					{@render staticField('Nama Penerima', k.namaPenerima)}
					{@render staticField('Tanggal Kwitansi', tgl(k.tgl))}
					<div class="sm:col-span-2">{@render staticField('Untuk Pembayaran', k.keterangan)}</div>
				</div>
				<section class="grid min-w-0 gap-2">
					<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Daftar Invoice</h3>
					<div class="overflow-auto rounded-md border">
						<table class="w-full text-sm">
							<thead>
								<tr class="border-b text-left text-muted-foreground">
									<th class="px-3 py-2 font-medium">No. Invoice</th>
									<th class="px-3 py-2 font-medium">Tgl Invoice</th>
									<th class="px-3 py-2 text-right font-medium">Total Netto</th>
								</tr>
							</thead>
							<tbody>
								{#each data.lines as l (l.id)}
									<tr class="border-b last:border-0">
										<td class="px-3 py-1.5 font-medium">{l.buktiId}</td>
										<td class="px-3 py-1.5">{tgl(l.tgl)}</td>
										<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.totalNetto)}</td>
									</tr>
								{:else}
									<tr><td colspan="3" class="px-3 py-6 text-center text-muted-foreground">Tidak ada invoice.</td></tr>
								{/each}
							</tbody>
							{#if data.lines.length}
								<tfoot>
									<tr class="bg-muted/40 font-medium">
										<td class="px-3 py-2" colspan="2">Total</td>
										<td class="px-3 py-2 text-right tabular-nums">{formatNumber(viewSum)}</td>
									</tr>
								</tfoot>
							{/if}
						</table>
					</div>
				</section>
			</div>
		{/if}
		<Dialog.Footer>
			<Button
				variant="outline"
				onclick={() => {
					viewOpen = false;
					onClose(false);
				}}>Tutup</Button
			>
			{#if data.selected}
				{@const k = data.selected}
				<Button variant="outline" onclick={() => cetak(k, 2)}><Printer /> Cetak Form 2</Button>
				<Button onclick={() => cetak(k, 1)}><Printer /> Cetak Form 1</Button>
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
				const bukti = (result.data as { buktiId?: string })?.buktiId;
				toast.success(action === 'kwProses' ? `Proses berhasil. No. Kwitansi: ${bukti}.` : 'Kwitansi dihapus.');
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="tab" value={data.tab} />
	<input type="hidden" name="kwId" value={target?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={pending === 'kwProses' ? 'Apakah Dokumen Kwitansi mau di proses?' : 'Hapus kwitansi?'}
	description={target
		? pending === 'kwProses'
			? `Kwitansi ${target.customerName} (${formatNumber(target.totalNetto)}) diberi nomor dan pindah ke Cetak Kwitansi. Setelah ini tidak bisa diedit lagi.`
			: `Kwitansi ${target.customerName} (${tgl(target.tgl)})${data.tab === 'tagihan' ? ' beserta daftar invoicenya' : ''} akan dihapus.`
		: ''}
	confirmLabel={pending === 'kwProses' ? 'Proses' : 'Hapus'}
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => actionForm?.requestSubmit()}
/>

<PrintPreviewDialog bind:src={preview} title="Kwitansi" />
