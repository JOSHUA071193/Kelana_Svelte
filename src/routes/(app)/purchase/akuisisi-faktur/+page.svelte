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
	import AfFormDialog from '$lib/components/akuisisi-faktur/af-form-dialog.svelte';
	import { TIPE_DETAIL, type AfTab, type AkuisisiFaktur } from '$lib/types/akuisisi-faktur';

	let { data } = $props();

	const isDraft = $derived(data.tab === 'draft');
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(m) - 1]}-${y}`;
	};

	/** tAP_AkuisisiFaktur1 grid1; History (_History) without Rate, Biaya Impor and Potongan UM. */
	const columns = $derived<DataTableColumn[]>([
		{ key: 'buktiId', label: 'No.Faktur#', sortable: true, filter: 'text', hideable: false },
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'supplierId', label: 'Supplier ID#', sortable: true, filter: 'text' },
		{ key: 'namaSupplier', label: 'Nama Supplier', sortable: true, filter: 'text', groupable: true },
		{ key: 'orderReff', label: 'No. P.O.', sortable: true, filter: 'text' },
		{ key: 'buktiReff', label: 'No. P.O. Pink', sortable: true, filter: 'text' },
		{ key: 'tglJthTempo', label: 'Tanggal Jth Tempo', sortable: true, type: 'date' },
		{ key: 'ppn', label: '% PPN', sortable: true, type: 'number', align: 'right' },
		{ key: 'currId', label: 'Curr. ID#', sortable: true, filter: 'text' },
		...(isDraft ? [{ key: 'currRate', label: 'Rate Rp.', sortable: true, type: 'number' as const, align: 'right' as const }] : []),
		{ key: 'totalKotor', label: 'Total Kotor', sortable: true, type: 'number', align: 'right' },
		...(isDraft ? [{ key: 'biayaImpor', label: 'Biaya Impor', sortable: true, type: 'number' as const, align: 'right' as const }] : []),
		{ key: 'totalPotongan', label: 'Total Potongan', sortable: true, type: 'number', align: 'right' },
		...(isDraft ? [{ key: 'totalPotonganUM', label: 'Potongan UM', sortable: true, type: 'number' as const, align: 'right' as const }] : []),
		{ key: 'totalPPN', label: 'Total PPN', sortable: true, type: 'number', align: 'right' },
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
	const switchTab = (tab: AfTab) => go({ tab, af: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	/* --- Form (new / edit) -------------------------------------------------------------------- */
	let formOpen = $state(false);
	let formMode = $state<'new' | 'edit'>('new');
	let afAtOpen = $state<string | null>(null);
	/** A new invoice, once saved, becomes the selected one: the form switches to it (old a13). */
	$effect(() => {
		if (formOpen && formMode === 'new' && data.afId && data.afId !== afAtOpen && data.selected) formMode = 'edit';
	});
	const formItem = $derived(formMode === 'edit' ? data.selected : null);
	function openNew() {
		formMode = 'new';
		afAtOpen = data.afId;
		formOpen = true;
	}
	async function openEdit(item: AkuisisiFaktur) {
		if (data.afId !== item.id) await go({ af: item.id });
		formMode = 'edit';
		formOpen = true;
	}

	/** History: the invoice's documents in a popup. */
	let detailOpen = $state(false);
	async function openDetail(item: AkuisisiFaktur) {
		if (data.afId !== item.id) await go({ af: item.id });
		detailOpen = true;
	}

	/* --- Delete / Approve ------------------------------------------------------------------------ */
	let target = $state<AkuisisiFaktur | null>(null);
	let pending = $state<'afDelete' | 'afApprove'>('afApprove');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: 'afDelete' | 'afApprove', item: AkuisisiFaktur) {
		pending = action;
		target = item;
		confirmOpen = true;
	}
	const detailTotal = $derived(data.detail.reduce((a, d) => a + d.totalNilai, 0));
</script>

<svelte:head>
	<title>Akuisisi Faktur Pembelian — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<PageHeader title="Akuisisi Faktur Pembelian">
	{#snippet actions()}
		{#if isDraft}<Button onclick={openNew}><Plus /> Tambah Faktur</Button>{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'draft', label: 'Akuisisi Faktur Pembelian' }, { id: 'history', label: 'History' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as AfTab)}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		{isDraft ? 'Akuisisi Faktur' : 'Faktur Pembelian'} <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari no. faktur, supplier, no. P.O, PO Pink, keterangan..."
	>
		{#snippet row(item: AkuisisiFaktur)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isDraft ? openEdit(item) : openDetail(item))} class="cursor-default">
							<TableCell class="font-medium whitespace-nowrap">{item.buktiId}</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.supplierId}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.namaSupplier}>{item.namaSupplier}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							<TableCell class="whitespace-nowrap">{item.buktiReff}</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(item.tglJthTempo)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.ppn)}</TableCell>
							<TableCell>{item.currId}</TableCell>
							{#if isDraft}<TableCell class="text-right tabular-nums">{formatNumber(item.currRate)}</TableCell>{/if}
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalKotor)}</TableCell>
							{#if isDraft}<TableCell class="text-right tabular-nums">{formatNumber(item.biayaImpor)}</TableCell>{/if}
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalPotongan)}</TableCell>
							{#if isDraft}<TableCell class="text-right tabular-nums">{formatNumber(item.totalPotonganUM)}</TableCell>{/if}
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalPPN)}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.totalNetto)}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit / Detail LBM</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('afApprove', item)}><Check /> Approved Dokumen</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('afDelete', item)}><Trash /> Delete</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openDetail(item)}><Eye /> Lihat Detail</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			Faktur yang belum di-approve, untuk P.O yang PIB Import-nya sudah di-approve. Klik kanan → Edit / Detail LBM (Generate Detail LBM, centang dokumen) / Approved Dokumen / Delete, atau klik dua kali.
		{:else}
			Faktur yang sudah di-approve. Klik kanan → Lihat Detail, atau klik dua kali.
		{/if}
	</p>
</div>

{#if isDraft}
	<AfFormDialog bind:open={formOpen} item={formItem} detail={formItem ? data.detail : []} />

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
					toast.success(action === 'afApprove' ? 'Proses Data berhasil.' : 'Faktur dihapus.');
					if (data.afId === target?.id) await go({ af: null });
					else await invalidateAll();
				} else if (result.type === 'failure') {
					toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
				}
			};
		}}
	>
		<input type="hidden" name="afId" value={target?.id ?? ''} />
	</form>

	<ConfirmDialog
		bind:open={confirmOpen}
		title={pending === 'afApprove' ? 'Yakin mau diproses?' : 'Hapus faktur?'}
		description={target
			? pending === 'afApprove'
				? `Faktur ${target.buktiId} (${target.namaSupplier}, netto ${formatNumber(target.totalNetto)}) dicocokkan dengan detail yang dicentang lalu pindah ke History. Baris yang tidak dicentang dibuang.`
				: `Faktur ${target.buktiId} beserta detail LBM-nya akan dihapus.`
			: ''}
		confirmLabel={pending === 'afApprove' ? 'Proses' : 'Hapus'}
		cancelLabel="Batal"
		loading={busy}
		onConfirm={() => actionForm?.requestSubmit()}
	/>
{:else}
	<Dialog.Root bind:open={detailOpen} onOpenChange={(o) => !o && go({ af: null })}>
		<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
			<Dialog.Header>
				<Dialog.Title>Faktur Pembelian {data.selected?.buktiId ?? ''}</Dialog.Title>
				<Dialog.Description>{#if data.selected}{data.selected.namaSupplier} · P.O {data.selected.orderReff} · {tgl(data.selected.tgl)}{/if}</Dialog.Description>
			</Dialog.Header>
			{#if data.selected}
				{@const h = data.selected}
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render staticField('Tanggal Jth Tempo', tgl(h.tglJthTempo))}
					{@render staticField('Curr. ID# / % PPN', `${h.currId} / ${formatNumber(h.ppn)}`)}
					{@render staticField('Total Kotor', formatNumber(h.totalKotor), true)}
					{@render staticField('Biaya Impor', formatNumber(h.biayaImpor), true)}
					{@render staticField('Potongan UM', formatNumber(h.totalPotonganUM), true)}
					{@render staticField('Total PPN', formatNumber(h.totalPPN), true)}
					{@render staticField('Total Netto', formatNumber(h.totalNetto), true)}
					{@render staticField('Keterangan', h.keterangan)}
				</div>
			{/if}
			<div class="max-h-[55vh] overflow-auto rounded-md border">
				<table class="w-full text-sm">
					<thead class="sticky top-0 bg-background">
						<tr class="border-b text-left text-muted-foreground">
							<th class="px-3 py-2 font-medium">LBM/LBK ID#</th>
							<th class="px-3 py-2 font-medium">Tanggal LBM</th>
							<th class="px-3 py-2 font-medium">Order Reff.#</th>
							<th class="px-3 py-2 font-medium">Reff. ID#</th>
							<th class="px-3 py-2 text-right font-medium">Nilai Kotor</th>
							<th class="px-3 py-2 text-right font-medium">Nilai Potongan</th>
							<th class="px-3 py-2 text-right font-medium">Nilai Netto</th>
							<th class="px-3 py-2 font-medium">Tipe</th>
							<th class="px-3 py-2 text-right font-medium">Total Tagihan</th>
						</tr>
					</thead>
					<tbody>
						{#each data.detail as d (d.id)}
							<tr class="border-b last:border-0">
								<td class="px-3 py-1.5 font-medium whitespace-nowrap">{d.buktiId}</td>
								<td class="px-3 py-1.5 whitespace-nowrap">{tgl(d.tgl)}</td>
								<td class="px-3 py-1.5 whitespace-nowrap">{d.orderReff}</td>
								<td class="px-3 py-1.5 whitespace-nowrap">{d.buktiReff}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.nilaiKotor)}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.nilaiPot)}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.nilaiNetto)}</td>
								<td class="px-3 py-1.5">{TIPE_DETAIL[d.tipeTrans] ?? d.tipeTrans}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.totalNilai)}</td>
							</tr>
						{:else}
							<tr><td colspan="9" class="px-3 py-6 text-center text-muted-foreground">{data.selected ? 'Tidak ada detail.' : 'Memuat…'}</td></tr>
						{/each}
					</tbody>
					{#if data.detail.length}
						<tfoot>
							<tr class="bg-muted/40 font-medium">
								<td class="px-3 py-2" colspan="8">Total</td>
								<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal)}</td>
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
