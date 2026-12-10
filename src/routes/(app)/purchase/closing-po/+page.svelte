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
	import Eye from '@lucide/svelte/icons/eye';
	import Ban from '@lucide/svelte/icons/ban';
	import { formatNumber } from '$lib/format';
	import type { ClosingPo } from '$lib/types/closing-po';

	let { data } = $props();

	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(m) - 1]}-${y}`;
	};
	const numCol = (key: string, label: string) => ({ key, label, sortable: true, type: 'number' as const, align: 'right' as const });

	/** tPurchaseOrder_Closing1 grid1, plus the quantity still to receive. */
	const columns: DataTableColumn[] = [
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'orderId', label: 'No. P.O.', sortable: true, filter: 'text', hideable: false },
		{ key: 'orderReff', label: 'Reff P.O. Pink', sortable: true, filter: 'text' },
		{ key: 'namaSupplier', label: 'Nama Supplier', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaPrinsipal', label: 'Nama Prinsipal', sortable: true, filter: 'text', groupable: true },
		{ key: 'currId', label: 'Currency', sortable: true, filter: 'text' },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' },
		numCol('totalKotor', 'Total Kotor'),
		numCol('totalPotongan', 'Total Potongan'),
		numCol('totalNetto', 'Total Netto'),
		numCol('totalSisa', 'Qty Sisa')
	];

	function go(params: Record<string, string | null>) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		return goto(url, { keepFocus: true, noScroll: true });
	}

	/** The P.O's lines (Qty P.O., Qty sudah terima, Sisa) in a popup. */
	let detailOpen = $state(false);
	async function openDetail(item: ClosingPo) {
		if (data.poId !== item.id) await go({ po: item.id });
		detailOpen = true;
	}

	/* --- Closing P.O. ----------------------------------------------------------------------------- */
	let target = $state<ClosingPo | null>(null);
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(item: ClosingPo) {
		target = item;
		confirmOpen = true;
	}
	const sum = (k: 'qty' | 'qtyTerima' | 'sisa') => data.lines.reduce((a, l) => a + l[k], 0);
</script>

<svelte:head>
	<title>Closing Purchase Order — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Closing Purchase Order" />

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Closing P.O. <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari no. P.O, PO Pink, supplier, prinsipal, keterangan..."
	>
		{#snippet row(item: ClosingPo)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => openDetail(item)} class="cursor-default">
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.namaSupplier}>{item.namaSupplier}</TableCell>
							<TableCell class="max-w-[200px] truncate" title={item.namaPrinsipal}>{item.namaPrinsipal}</TableCell>
							<TableCell>{item.currId}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalKotor)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalPotongan)}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.totalNetto)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalSisa)}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openDetail(item)}><Eye /> Lihat Detail</ContextMenu.Item>
					<ContextMenu.Separator />
					<ContextMenu.Item class="text-destructive" onSelect={() => ask(item)}><Ban /> Closing P.O.</ContextMenu.Item>
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		P.O Anda yang sudah diproses dan masih ada sisa barang yang belum diterima. Klik kanan → Lihat Detail / Closing P.O., atau klik dua kali. P.O yang ditutup tidak bisa diterima lagi di Penerimaan.
	</p>
</div>

<Dialog.Root bind:open={detailOpen} onOpenChange={(o) => !o && go({ po: null })}>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1000px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>Detail P.O {data.selected?.orderId ?? ''}</Dialog.Title>
			<Dialog.Description>{#if data.selected}{data.selected.namaSupplier} · {tgl(data.selected.tgl)} · PO Pink {data.selected.orderReff}{/if}</Dialog.Description>
		</Dialog.Header>
		<div class="max-h-[60vh] overflow-auto rounded-md border">
			<table class="w-full text-sm">
				<thead class="sticky top-0 bg-background">
					<tr class="border-b text-left text-muted-foreground">
						<th class="px-3 py-2 font-medium">Stok#</th>
						<th class="px-3 py-2 font-medium">Nama Produk</th>
						<th class="px-3 py-2 text-right font-medium">Qty P.O.</th>
						<th class="px-3 py-2 text-right font-medium">Qty Sdh Terima</th>
						<th class="px-3 py-2 text-right font-medium">Sisa</th>
					</tr>
				</thead>
				<tbody>
					{#each data.lines as l (l.id)}
						<tr class={['border-b last:border-0', l.sisa > 0 && 'bg-amber-500/5']}>
							<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.stokId}</td>
							<td class="px-3 py-1.5">{l.namaProduk}</td>
							<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
							<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qtyTerima)}</td>
							<td class="px-3 py-1.5 text-right font-medium tabular-nums">{formatNumber(l.sisa)}</td>
						</tr>
					{:else}
						<tr><td colspan="5" class="px-3 py-6 text-center text-muted-foreground">{data.selected ? 'Tidak ada detail.' : 'Memuat…'}</td></tr>
					{/each}
				</tbody>
				{#if data.lines.length}
					<tfoot>
						<tr class="bg-muted/40 font-medium">
							<td class="px-3 py-2" colspan="2">Total</td>
							<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('qty'))}</td>
							<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('qtyTerima'))}</td>
							<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('sisa'))}</td>
						</tr>
					</tfoot>
				{/if}
			</table>
		</div>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (detailOpen = false)}>Tutup</Button>
			{#if data.selected}
				{@const sel = data.selected}
				<Button variant="destructive" onclick={() => ask(sel)}><Ban /> Closing P.O.</Button>
			{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<form
	bind:this={actionForm}
	method="POST"
	action="?/close"
	class="hidden"
	use:enhance={() => {
		busy = true;
		return async ({ result }) => {
			busy = false;
			confirmOpen = false;
			if (result.type === 'success') {
				toast.success(`P.O ${target?.orderId ?? ''} ditutup.`);
				if (data.poId === target?.id) {
					detailOpen = false;
					await go({ po: null });
				} else await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="poId" value={target?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title="Apakah P.O. mau ditutup?"
	description={target ? `P.O ${target.orderId} (${target.namaSupplier}) ditandai selesai; sisa ${formatNumber(target.totalSisa)} qty tidak bisa diterima lagi.` : ''}
	confirmLabel="Closing P.O."
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => actionForm?.requestSubmit()}
/>
