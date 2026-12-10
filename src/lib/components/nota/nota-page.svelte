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
	import { exportLoader } from '$lib/table-filter';
	import NotaFormDialog from './nota-form-dialog.svelte';
	import { NOTA_KIND, type Nota, type NotaKind, type NotaLookups, type NotaTab, type NotaTotals } from '$lib/types/nota';
	import type { MemberInfo } from '$lib/types/member';
	import type { PaginatedResult } from '$lib/types';

	let {
		data
	}: {
		data: {
			kind: NotaKind;
			memberId: number;
			member: MemberInfo | null;
			tab: NotaTab;
			lookups: NotaLookups;
			result: PaginatedResult<Nota> & { totals: NotaTotals };
		};
	} = $props();

	const meta = $derived(NOTA_KIND[data.kind]);
	const isDraft = $derived(data.tab === 'draft');
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};

	/** grid1 of the old draft / History controller (History adds the number Approved gave). */
	const columns = $derived<DataTableColumn[]>([
		...(isDraft ? [] : [{ key: 'buktiId', label: 'Bukti#', sortable: true, filter: 'text' as const, hideable: false }]),
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'tglJthTempo', label: 'Tgl Jatuh Tempo', sortable: true, type: 'date' },
		{ key: 'partyName', label: `Nama ${meta.party}`, sortable: true, filter: 'text' },
		{ key: 'orderReff', label: 'Order Reff#', sortable: true, filter: 'text' },
		{ key: 'buktiReff', label: 'Bukti Reff#', sortable: true, filter: 'text' },
		{ key: 'currId', label: 'Curr. ID#', sortable: true, filter: 'text' },
		{ key: 'totalKotor', label: 'Total Kotor', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'totalPotongan', label: 'Total Potongan', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'totalPPN', label: 'Total PPN', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'totalNetto', label: 'Total Netto', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'accountId', label: 'Account ID#', sortable: true, filter: 'text' },
		{ key: 'accountName', label: 'Account Name', sortable: true, filter: 'text' },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' }
	]);
	const loadExportRows = $derived(exportLoader<Nota>(`${meta.path}/export`, () => pageState.url.search));

	// `tab` is always set, never removed: a bare path would be sent back to the query this list was
	// last left with ($lib/grid-state).
	function switchTab(tab: NotaTab) {
		const url = new URL(pageState.url);
		url.searchParams.set('tab', tab);
		for (const k of ['page', 'sortBy', 'sortDir', 'search', 'focus']) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}

	let formOpen = $state(false);
	let formItem = $state<Nota | null>(null);
	function openForm(item: Nota | null) {
		formItem = item;
		formOpen = true;
	}

	let viewOpen = $state(false);
	let viewItem = $state<Nota | null>(null);
	function openView(item: Nota) {
		viewItem = item;
		viewOpen = true;
	}

	let target = $state<Nota | null>(null);
	let pending = $state<'delete' | 'approve'>('approve');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: 'delete' | 'approve', item: Nota) {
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
			onclick={() => switchTab(t.id as NotaTab)}>{t.label}</button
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
		searchPlaceholder={`Cari bukti, ${meta.party.toLowerCase()}, reff, account, keterangan...`}
	>
		{#snippet row(item: Nota)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isDraft ? openForm(item) : openView(item))} class="cursor-default">
							{#if !isDraft}<TableCell class="font-medium whitespace-nowrap">{item.buktiId}</TableCell>{/if}
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(item.tglJthTempo)}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={`${item.partyId} — ${item.partyName}`}>{item.partyName}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							<TableCell class="whitespace-nowrap">{item.buktiReff}</TableCell>
							<TableCell>{item.currId}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalKotor)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalPotongan)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalPPN)}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.totalNetto)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.accountId}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.accountName}>{item.accountName}</TableCell>
							<TableCell class="max-w-[240px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openForm(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('approve', item)}><Check /> Approved Dokumen {meta.title}</ContextMenu.Item>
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
			Dokumen yang belum di-approve. Klik kanan → Edit / Approved Dokumen / Delete, atau klik dua kali untuk Edit.
		{:else}
			Dokumen yang sudah di-approve. Klik kanan → Lihat Data, atau klik dua kali.
		{/if}
	</p>
</div>

{#if isDraft}
	<NotaFormDialog bind:open={formOpen} item={formItem} kind={data.kind} lookups={data.lookups} />
{/if}

<Dialog.Root bind:open={viewOpen}>
	<Dialog.Content class="grid-cols-1 sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title>{meta.title} {viewItem?.buktiId ?? ''}</Dialog.Title>
			<Dialog.Description>{viewItem?.partyName ?? ''}</Dialog.Description>
		</Dialog.Header>
		{#if viewItem}
			{@const d = viewItem}
			<div class="grid gap-3 sm:grid-cols-2">
				{@render staticField('Tanggal', tgl(d.tgl))}
				{@render staticField('Tgl Jatuh Tempo', tgl(d.tglJthTempo))}
				{@render staticField(`${meta.party} ID#`, d.partyId)}
				{@render staticField(`Nama ${meta.party}`, d.partyName)}
				{@render staticField('Order Reff#', d.orderReff)}
				{@render staticField('Bukti Reff#', d.buktiReff)}
				{@render staticField('Curr. ID# / % PPN', `${d.currId} / ${formatNumber(d.ppn)}`)}
				{@render staticField('Account', `${d.accountId} — ${d.accountName}`)}
				{@render staticField('Total Kotor', formatNumber(d.totalKotor), true)}
				{@render staticField('Total Potongan', formatNumber(d.totalPotongan), true)}
				{@render staticField('Total PPN', formatNumber(d.totalPPN), true)}
				{@render staticField('Total Netto', formatNumber(d.totalNetto), true)}
				<div class="sm:col-span-2">{@render staticField('Keterangan', d.keterangan)}</div>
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
				toast.success(action === 'approve' ? ((result.data as { pesan?: string })?.pesan ?? 'Berhasil.') : `${meta.title} dihapus.`);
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
	title={pending === 'approve' ? 'Yakin data ini mau diproses?' : `Hapus ${meta.title.toLowerCase()}?`}
	description={target
		? pending === 'approve'
			? `${meta.title} ${target.partyName} (netto ${formatNumber(target.totalNetto)}) diberi nomor dan pindah ke History. Setelah ini tidak bisa diedit lagi.`
			: `${meta.title} ${target.partyName} (${tgl(target.tgl)}, ${formatNumber(target.totalNetto)}) akan dihapus.`
		: ''}
	confirmLabel={pending === 'approve' ? 'Proses' : 'Hapus'}
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => actionForm?.requestSubmit()}
/>
