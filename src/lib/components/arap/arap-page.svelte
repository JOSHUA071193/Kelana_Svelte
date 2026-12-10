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
	import ThumbsUp from '@lucide/svelte/icons/thumbs-up';
	import Eye from '@lucide/svelte/icons/eye';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import ArapFormDialog from './arap-form-dialog.svelte';
	import { ARAP_KIND, type Arap, type ArapKind, type ArapTab, type ArapTotals } from '$lib/types/arap';
	import type { MemberInfo } from '$lib/types/member';
	import type { PaginatedResult } from '$lib/types';

	let {
		data
	}: {
		data: { kind: ArapKind; memberId: number; member: MemberInfo | null; tab: ArapTab; result: PaginatedResult<Arap> & { totals: ArapTotals } };
	} = $props();

	const meta = $derived(ARAP_KIND[data.kind]);
	const isDraft = $derived(data.tab === 'draft');
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};

	/** grid1 of the old draft / History controller. */
	const columns = $derived<DataTableColumn[]>([
		{ key: 'tanggal', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'noBukti', label: meta.noBuktiLabel, sortable: true, filter: 'text', hideable: false },
		{ key: 'accountNo', label: `Kode ${meta.party}#`, sortable: true, filter: 'text' },
		{ key: 'accountName', label: `Nama ${meta.party}`, sortable: true, filter: 'text' },
		{ key: 'dpp', label: 'DPP', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'ppn', label: 'PPN', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'tagihan', label: 'Tagihan', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'noPajak', label: 'No Pajak#', sortable: true, filter: 'text' },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' }
	]);
	const loadExportRows = $derived(exportLoader<Arap>(`${meta.path}/export`, () => pageState.url.search));

	// `tab` is always set, never removed: a bare path would be sent back to the query this list was
	// last left with ($lib/grid-state).
	function switchTab(tab: ArapTab) {
		const url = new URL(pageState.url);
		url.searchParams.set('tab', tab);
		for (const k of ['page', 'sortBy', 'sortDir', 'search', 'focus']) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}

	let formOpen = $state(false);
	let formItem = $state<Arap | null>(null);
	function openForm(item: Arap | null) {
		formItem = item;
		formOpen = true;
	}

	let viewOpen = $state(false);
	let viewItem = $state<Arap | null>(null);
	function openView(item: Arap) {
		viewItem = item;
		viewOpen = true;
	}

	let target = $state<Arap | null>(null);
	let pending = $state<'delete' | 'approve'>('approve');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: 'delete' | 'approve', item: Arap) {
		pending = action;
		target = item;
		confirmOpen = true;
	}
</script>

<svelte:head>
	<title>{meta.title} — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<PageHeader title={meta.title}>
	{#snippet actions()}
		{#if isDraft}
			<Button onclick={() => openForm(null)}><Plus /> Tambah {meta.title}</Button>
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
	{#each [{ id: 'draft', label: meta.title }, { id: 'history', label: 'History' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as ArapTab)}>{t.label}</button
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
		searchPlaceholder={`Cari no bukti, ${meta.party.toLowerCase()}, no pajak, keterangan...`}
	>
		{#snippet row(item: Arap)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isDraft ? openForm(item) : openView(item))} class="cursor-default">
							<TableCell class="whitespace-nowrap">{tgl(item.tanggal)}</TableCell>
							<TableCell class="font-medium whitespace-nowrap">{item.noBukti}</TableCell>
							<TableCell class="whitespace-nowrap">{item.accountNo}</TableCell>
							<TableCell class="max-w-[280px] truncate" title={item.accountName}>{item.accountName}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.dpp)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.ppn)}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.tagihan)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.noPajak}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openForm(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('approve', item)}><ThumbsUp /> Approved</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('delete', item)}><Trash /> Delete</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openView(item)}><Eye /> Lihat Data</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			Dokumen yang belum di-approve. Klik kanan → Edit / Approved / Delete, atau klik dua kali untuk Edit.
		{:else}
			Dokumen yang sudah di-approve. Klik kanan → Lihat Data, atau klik dua kali.
		{/if}
	</p>
</div>

{#if isDraft}
	<ArapFormDialog bind:open={formOpen} item={formItem} kind={data.kind} />
{/if}

<Dialog.Root bind:open={viewOpen}>
	<Dialog.Content class="grid-cols-1 sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title>{meta.title} {viewItem?.noBukti ?? ''}</Dialog.Title>
			<Dialog.Description>{viewItem?.accountName ?? ''}</Dialog.Description>
		</Dialog.Header>
		{#if viewItem}
			{@const d = viewItem}
			<div class="grid gap-3 sm:grid-cols-2">
				{@render staticField('Tanggal', tgl(d.tanggal))}
				{@render staticField(meta.noBuktiLabel, d.noBukti)}
				{@render staticField(`Kode ${meta.party}#`, d.accountNo)}
				{@render staticField(`Nama ${meta.party}`, d.accountName)}
				<div class="sm:col-span-2">{@render staticField('Keterangan', d.keterangan)}</div>
				{@render staticField('DPP', formatNumber(d.dpp), true)}
				{@render staticField('PPN', formatNumber(d.ppn), true)}
				{@render staticField('Tagihan', formatNumber(d.tagihan), true)}
				{#if d.ppn !== 0}{@render staticField('No Pajak#', d.noPajak)}{/if}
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
				toast.success(action === 'approve' ? `${meta.title} ${target?.noBukti ?? ''} di-approve.` : `${meta.title} dihapus.`);
				await invalidateAll();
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
	title={pending === 'approve' ? 'Yakin data ini mau di-proses?' : `Hapus ${meta.title.toLowerCase()}?`}
	description={target
		? pending === 'approve'
			? `${target.noBukti} — ${target.accountName} (tagihan ${formatNumber(target.tagihan)}) pindah ke History dan tidak bisa diedit lagi.`
			: `${target.noBukti} — ${target.accountName} (${tgl(target.tanggal)}, ${formatNumber(target.tagihan)}) akan dihapus.`
		: ''}
	confirmLabel={pending === 'approve' ? 'Proses' : 'Hapus'}
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => actionForm?.requestSubmit()}
/>
