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
	import { formatNumber } from '$lib/format';
	import PibFormDialog from '$lib/components/pib/pib-form-dialog.svelte';
	import { PUNGUTAN, type Pib, type PibTab } from '$lib/types/pib';

	let { data } = $props();

	const isDraft = $derived(data.tab === 'draft');
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(m) - 1]}-${y}`;
	};
	const numCol = (key: string, label: string) => ({ key, label, sortable: true, type: 'number' as const, align: 'right' as const });

	/** tAP_PIB1 grid1; History (_History) adds Total Pabean Rp and Total Pungutan. */
	const columns = $derived<DataTableColumn[]>([
		{ key: 'pibNo', label: 'No. PIB', sortable: true, filter: 'text', hideable: false },
		{ key: 'tglPib', label: 'Tanggal PIB', sortable: true, type: 'date' },
		{ key: 'orderId', label: 'No. PO', sortable: true, filter: 'text' },
		{ key: 'supplierId', label: 'Supplier ID', sortable: true, filter: 'text' },
		{ key: 'namaSupplier', label: 'Nama Supplier', sortable: true, filter: 'text', groupable: true },
		{ key: 'currId', label: 'Curr ID', sortable: true, filter: 'text' },
		numCol('rateRp', 'Rate Rp.'),
		numCol('totalOrder', 'Total Order'),
		numCol('totalAssuransi', 'Total Assuransi'),
		numCol('totalFreight', 'Total Freight'),
		numCol('totalPabean', 'Total Pabean'),
		...(isDraft ? [] : [numCol('totalPabeanRp', 'Total Pabean Rp.'), numCol('totalPungutan', 'Total Pungutan')]),
		...PUNGUTAN.map((p) => numCol(p.key, `% ${p.label}`))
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
	const switchTab = (tab: PibTab) => go({ tab, pib: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	/* --- Form (new / edit) -------------------------------------------------------------------- */
	let formOpen = $state(false);
	let formMode = $state<'new' | 'edit'>('new');
	let pibAtOpen = $state<string | null>(null);
	/** A new PIB, once saved, becomes the selected one: the form switches to it (old a13). */
	$effect(() => {
		if (formOpen && formMode === 'new' && data.pibId && data.pibId !== pibAtOpen && data.selected) formMode = 'edit';
	});
	const formItem = $derived(formMode === 'edit' ? data.selected : null);
	function openNew() {
		formMode = 'new';
		pibAtOpen = data.pibId;
		formOpen = true;
	}
	async function openEdit(item: Pib) {
		if (data.pibId !== item.id) await go({ pib: item.id });
		formMode = 'edit';
		formOpen = true;
	}

	/** History: the PIB's values, levies and items in a popup. */
	let detailOpen = $state(false);
	async function openDetail(item: Pib) {
		if (data.pibId !== item.id) await go({ pib: item.id });
		detailOpen = true;
	}

	/* --- Delete / Approve ------------------------------------------------------------------------ */
	let target = $state<Pib | null>(null);
	let pending = $state<'pibDelete' | 'pibApprove'>('pibApprove');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: 'pibDelete' | 'pibApprove', item: Pib) {
		pending = action;
		target = item;
		confirmOpen = true;
	}
	const itemsNetto = $derived(data.items.reduce((a, d) => a + d.netto, 0));
</script>

<svelte:head>
	<title>PIB Import — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<PageHeader title="PIB Import">
	{#snippet actions()}
		{#if isDraft}<Button onclick={openNew}><Plus /> Tambah PIB</Button>{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'draft', label: 'PIB Import' }, { id: 'history', label: 'History' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as PibTab)}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		{isDraft ? 'PIB Import' : 'PIB Import Approved'} <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari no. PIB, no. PO, supplier, curr..."
	>
		{#snippet row(item: Pib)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isDraft ? openEdit(item) : openDetail(item))} class="cursor-default">
							<TableCell class="font-medium whitespace-nowrap">{item.pibNo}</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(item.tglPib)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderId}</TableCell>
							<TableCell class="whitespace-nowrap">{item.supplierId}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.namaSupplier}>{item.namaSupplier}</TableCell>
							<TableCell>{item.currId}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.rateRp)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalOrder)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalAssuransi)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalFreight)}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.totalPabean)}</TableCell>
							{#if !isDraft}
								<TableCell class="text-right tabular-nums">{formatNumber(item.totalPabeanRp)}</TableCell>
								<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.totalPungutan)}</TableCell>
							{/if}
							{#each PUNGUTAN as p (p.key)}
								<TableCell class="text-right tabular-nums">{formatNumber(item.levies[p.key].persen)}</TableCell>
							{/each}
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit / Detail Item</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('pibApprove', item)}><Check /> Approved Dokumen</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('pibDelete', item)}><Trash /> Delete</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openDetail(item)}><Eye /> Lihat Detail</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			PIB yang belum di-approve. Klik kanan → Edit / Detail Item / Approved Dokumen / Delete, atau klik dua kali. Approve menghitung nilai Rupiah dan pungutannya.
		{:else}
			PIB yang sudah di-approve. Klik kanan → Lihat Detail, atau klik dua kali.
		{/if}
	</p>
</div>

{#if isDraft}
	<PibFormDialog bind:open={formOpen} item={formItem} items={formItem ? data.items : []} />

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
					toast.success(action === 'pibApprove' ? 'Proses Approved Dokumen PIB berhasil.' : 'PIB dihapus.');
					if (data.pibId === target?.id) await go({ pib: null });
					else await invalidateAll();
				} else if (result.type === 'failure') {
					toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
				}
			};
		}}
	>
		<input type="hidden" name="pibId" value={target?.id ?? ''} />
	</form>

	<ConfirmDialog
		bind:open={confirmOpen}
		title={pending === 'pibApprove' ? 'Yakin data ini diproses?' : 'Hapus PIB?'}
		description={target
			? pending === 'pibApprove'
				? `PIB ${target.pibNo} (P.O ${target.orderId}, ${target.currId} ${formatNumber(target.totalPabean)} × ${formatNumber(target.rateRp)}) dihitung ke Rupiah beserta pungutannya lalu pindah ke History.`
				: `PIB ${target.pibNo} beserta detail item-nya akan dihapus.`
			: ''}
		confirmLabel={pending === 'pibApprove' ? 'Proses' : 'Hapus'}
		cancelLabel="Batal"
		loading={busy}
		onConfirm={() => actionForm?.requestSubmit()}
	/>
{:else}
	<Dialog.Root bind:open={detailOpen} onOpenChange={(o) => !o && go({ pib: null })}>
		<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1100px,95vw)]">
			<Dialog.Header>
				<Dialog.Title>PIB {data.selected?.pibNo ?? ''}</Dialog.Title>
				<Dialog.Description>{#if data.selected}{data.selected.namaSupplier} · P.O {data.selected.orderId} · {tgl(data.selected.tglPib)}{/if}</Dialog.Description>
			</Dialog.Header>
			{#if data.selected}
				{@const h = data.selected}
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render staticField('Curr ID / Rate Rp.', `${h.currId} / ${formatNumber(h.rateRp)}`)}
					{@render staticField('Total Order', `${formatNumber(h.totalOrder)} → Rp ${formatNumber(h.totalOrderRp)}`, true)}
					{@render staticField('Total Assuransi', `${formatNumber(h.totalAssuransi)} → Rp ${formatNumber(h.totalAssuransiRp)}`, true)}
					{@render staticField('Total Freight', `${formatNumber(h.totalFreight)} → Rp ${formatNumber(h.totalFreightRp)}`, true)}
					{@render staticField('Total Pabean', formatNumber(h.totalPabean), true)}
					{@render staticField('Total Pabean Rp.', formatNumber(h.totalPabeanRp), true)}
					{@render staticField('Total Pungutan Rp.', formatNumber(h.totalPungutan), true)}
				</div>
				<div class="overflow-x-auto rounded-md border">
					<table class="w-full text-sm">
						<thead>
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Jenis Pungutan</th>
								<th class="px-3 py-2 text-right font-medium">% Pungutan</th>
								<th class="px-3 py-2 text-right font-medium">% Pembayaran</th>
								<th class="px-3 py-2 text-right font-medium">Nilai Rp.</th>
							</tr>
						</thead>
						<tbody>
							{#each PUNGUTAN as p (p.key)}
								<tr class="border-b last:border-0">
									<td class="px-3 py-1.5 font-medium">{p.label}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(h.levies[p.key].persen)}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(h.levies[p.key].bayar)}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(h.levies[p.key].rp)}</td>
								</tr>
							{/each}
						</tbody>
						<tfoot>
							<tr class="bg-muted/40 font-medium">
								<td class="px-3 py-2" colspan="3">Total Pungutan</td>
								<td class="px-3 py-2 text-right tabular-nums">{formatNumber(h.totalPungutan)}</td>
							</tr>
						</tfoot>
					</table>
				</div>
			{/if}
			<div class="max-h-[40vh] overflow-auto rounded-md border">
				<table class="w-full text-sm">
					<thead class="sticky top-0 bg-background">
						<tr class="border-b text-left text-muted-foreground">
							<th class="px-3 py-2 font-medium">Stok ID#</th>
							<th class="px-3 py-2 font-medium">Nama Produk</th>
							<th class="px-3 py-2 text-right font-medium">Qty Beli</th>
							<th class="px-3 py-2 text-right font-medium">Harga Satuan</th>
							<th class="px-3 py-2 text-right font-medium">Total Netto</th>
						</tr>
					</thead>
					<tbody>
						{#each data.items as d (d.id)}
							<tr class="border-b last:border-0">
								<td class="px-3 py-1.5 font-medium whitespace-nowrap">{d.stokId}</td>
								<td class="px-3 py-1.5">{d.namaProduk}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.qty)}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.hrg)}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.netto)}</td>
							</tr>
						{:else}
							<tr><td colspan="5" class="px-3 py-6 text-center text-muted-foreground">{data.selected ? 'Tidak ada item.' : 'Memuat…'}</td></tr>
						{/each}
					</tbody>
					{#if data.items.length}
						<tfoot>
							<tr class="bg-muted/40 font-medium">
								<td class="px-3 py-2" colspan="4">Total</td>
								<td class="px-3 py-2 text-right tabular-nums">{formatNumber(itemsNetto)}</td>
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
