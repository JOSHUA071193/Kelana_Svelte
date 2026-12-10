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
	import Check from '@lucide/svelte/icons/check';
	import Eye from '@lucide/svelte/icons/eye';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { formatNumber } from '$lib/format';
	import UmbFormDialog from '$lib/components/uang-muka-pembelian/umb-form-dialog.svelte';
	import type { UangMukaPembelian as UangMuka, UmbTab as UmTab } from '$lib/types/uang-muka-pembelian';

	let { data } = $props();

	const isDraft = $derived(data.tab === 'uang-muka');
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};

	/** tAP_UM1 / tAP_UM1_History grid1 (History adds the number Approved gave). */
	const columns = $derived<DataTableColumn[]>([
		...(isDraft ? [] : [{ key: 'buktiId', label: 'Bukti#', sortable: true, filter: 'text' as const, hideable: false }]),
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'supplierId', label: 'Supplier ID#', sortable: true, filter: 'text' },
		{ key: 'namaSupplier', label: 'Nama Supplier', sortable: true, filter: 'text' },
		{ key: 'orderReff', label: 'No. P.O.', sortable: true, filter: 'text' },
		{ key: 'buktiReff', label: 'Reff P.O. Pink', sortable: true, filter: 'text' },
		{ key: 'tglJthTempo', label: 'Tanggal Jth Tempo', sortable: true, type: 'date' },
		...(isDraft ? [] : [{ key: 'ppn', label: '% PPN', sortable: true, type: 'number' as const, align: 'right' as const }]),
		{ key: 'currId', label: 'Curr. ID#', sortable: true, filter: 'text' },
		{ key: 'totalKotor', label: 'Total Kotor', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'totalPotongan', label: 'Total Potongan', sortable: true, type: 'number', align: 'right' },
		{ key: 'totalPPN', label: 'Total PPN', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'totalNetto', label: 'Total Netto', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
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
	const switchTab = (tab: UmTab) => go({ tab, um: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	let formOpen = $state(false);
	let formItem = $state<UangMuka | null>(null);
	function openNew() {
		formItem = null;
		formOpen = true;
	}
	function openEdit(item: UangMuka) {
		formItem = item;
		formOpen = true;
	}

	let viewOpen = $state(false);
	let viewItem = $state<UangMuka | null>(null);
	function openView(item: UangMuka) {
		viewItem = item;
		viewOpen = true;
	}

	let target = $state<UangMuka | null>(null);
	let pending = $state<'umDelete' | 'umApprove'>('umApprove');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: 'umDelete' | 'umApprove', item: UangMuka) {
		pending = action;
		target = item;
		confirmOpen = true;
	}
</script>

<svelte:head>
	<title>Generate Uang Muka Pembelian — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<PageHeader title="Generate Uang Muka Pembelian">
	{#snippet actions()}
		{#if isDraft}
			<Button onclick={openNew}><Plus /> Tambah Uang Muka</Button>
		{:else}
			<Button variant="outline" onclick={() => invalidateAll()}><RefreshCw /> Refresh</Button>
		{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'uang-muka', label: 'Uang Muka Pembelian' }, { id: 'history', label: 'History' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as UmTab)}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		{isDraft ? 'Uang Muka Pembelian' : 'History Uang Muka'} <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[15, 30, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		totals={data.result.totals}
		searchPlaceholder="Cari bukti, supplier, no. P.O, reff PO Pink, keterangan..."
	>
		{#snippet row(item: UangMuka)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isDraft ? openEdit(item) : openView(item))} class="cursor-default">
							{#if !isDraft}<TableCell class="font-medium whitespace-nowrap">{item.buktiId}</TableCell>{/if}
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.supplierId}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={item.namaSupplier}>{item.namaSupplier}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							<TableCell class="whitespace-nowrap">{item.buktiReff}</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(item.tglJthTempo)}</TableCell>
							{#if !isDraft}<TableCell class="text-right tabular-nums">{formatNumber(item.ppn)}</TableCell>{/if}
							<TableCell>{item.currId}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalKotor)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalPotongan)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalPPN)}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.totalNetto)}</TableCell>
							<TableCell class="max-w-[240px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('umApprove', item)}><Check /> Approved Dokumen</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('umDelete', item)}><Trash /> Delete</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openView(item)}><Eye /> Lihat Data</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			Uang muka buatan Anda yang belum di-approve. Klik kanan → Edit / Approved Dokumen / Delete, atau klik dua kali untuk Edit.
		{:else}
			Uang muka pembelian yang sudah di-approve. Klik kanan → Lihat Data, atau klik dua kali.
		{/if}
	</p>
</div>

{#if isDraft}
	<UmbFormDialog bind:open={formOpen} item={formItem} ppn={data.ppn} />
{/if}

<Dialog.Root bind:open={viewOpen}>
	<Dialog.Content class="grid-cols-1 sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title>Uang Muka {viewItem?.buktiId ?? ''}</Dialog.Title>
			<Dialog.Description>{viewItem?.namaSupplier ?? ''}</Dialog.Description>
		</Dialog.Header>
		{#if viewItem}
			{@const u = viewItem}
			<div class="grid gap-3 sm:grid-cols-2">
				{@render staticField('Tanggal', tgl(u.tgl))}
				{@render staticField('Tanggal Jth Tempo', tgl(u.tglJthTempo))}
				{@render staticField('Supplier', `${u.namaSupplier} (${u.supplierId})`)}
				{@render staticField('No. P.O.', u.orderReff)}
				{@render staticField('Reff P.O. Pink', u.buktiReff)}
				{@render staticField('Curr. ID# / % PPN', `${u.currId} / ${formatNumber(u.ppn)}`)}
				{@render staticField('Total Kotor', formatNumber(u.totalKotor), true)}
				{@render staticField('Total PPN', formatNumber(u.totalPPN), true)}
				{@render staticField('Total Potongan', formatNumber(u.totalPotongan), true)}
				{@render staticField('Total Netto', formatNumber(u.totalNetto), true)}
				<div class="sm:col-span-2">{@render staticField('Keterangan', u.keterangan)}</div>
			</div>
		{/if}
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (viewOpen = false)}>Tutup</Button>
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
				toast.success(action === 'umApprove' ? `Proses Approved Dokumen ${bukti} Berhasil.` : 'Uang muka dihapus.');
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="umId" value={target?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={pending === 'umApprove' ? 'Yakin mau diproses?' : 'Hapus uang muka?'}
	description={target
		? pending === 'umApprove'
			? `Uang muka ${target.namaSupplier} (netto ${formatNumber(target.totalNetto)}) diberi nomor dan pindah ke History. Setelah ini tidak bisa diedit lagi.`
			: `Uang muka ${target.namaSupplier} (${tgl(target.tgl)}, ${formatNumber(target.totalNetto)}) akan dihapus.`
		: ''}
	confirmLabel={pending === 'umApprove' ? 'Proses' : 'Hapus'}
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => actionForm?.requestSubmit()}
/>
