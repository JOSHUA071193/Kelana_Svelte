<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import { Button } from '$lib/components/ui/button';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import type { StokAkhirPageData } from '$lib/server/stok-akhir-route';
	import type { StokAkhirRow } from '$lib/types/report-sales';

	/**
	 * LAPORAN STOK AKHIR (COT ReportINV2_StokAkhir_BJ1): Member, Daftar Gudang (finished goods),
	 * then the picked warehouse's stock. `base` is the menu path, for the export link.
	 */
	let { data, base }: { data: StokAkhirPageData; base: string } = $props();

	const whole = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 0 });

	/** ReportINV2_StokAkhir_BJ2 grid1. */
	const columns: DataTableColumn[] = [
		{ key: 'namaGudang', label: 'Nama Gudang', sortable: true },
		{ key: 'namaPrinsipal', label: 'Nama Prinsipal', sortable: true, filter: 'text', groupable: true },
		{ key: 'produkId', label: 'Kode Produk', sortable: true, filter: 'text', hideable: false },
		{ key: 'namaProduk', label: 'Nama Produk', sortable: true, filter: 'text' },
		{ key: 'qtyAkhir', label: 'Qty Akhir', sortable: true, type: 'number', align: 'right', aggregate: 'sum', format: (v) => whole(Number(v)) }
	];

	const loadExportRows = $derived(exportLoader<StokAkhirRow>(`${base}/export`, () => pageState.url.search));

	/** Picking a warehouse starts its list from the first page, like the old linked grid. */
	function pick(gudangId: string) {
		if (gudangId === data.gudangId) return;
		const url = new URL(pageState.url);
		url.searchParams.set('gudang', gudangId);
		for (const k of ['page', 'search', 'sortBy', 'sortDir', 'focus']) url.searchParams.delete(k);
		for (const k of [...url.searchParams.keys()]) if (k.startsWith('f_')) url.searchParams.delete(k);
		goto(url, { keepFocus: true, noScroll: true });
	}

	const gudangName = $derived(data.gudang.find((g) => g.gudangId === data.gudangId)?.namaGudang ?? '');
</script>

<svelte:head>
	<title>Stok Akhir Barang — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Laporan Stok Akhir">
	{#snippet actions()}
		<Button variant="outline" onclick={() => invalidateAll()}><RefreshCw /> Refresh</Button>
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<section class="mt-4 overflow-hidden rounded-md border">
	<div class="border-b bg-muted/40 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
		Daftar Gudang Barang Jadi
	</div>
	<table class="w-full text-sm">
		<thead>
			<tr class="border-b text-left text-xs text-muted-foreground">
				<th class="w-40 px-3 py-1.5 font-normal">Gudang#</th>
				<th class="px-3 py-1.5 font-normal">Nama Gudang</th>
			</tr>
		</thead>
		<tbody>
			{#each data.gudang as g (g.gudangId)}
				<tr
					class={['cursor-pointer border-b last:border-0 hover:bg-muted/50', g.gudangId === data.gudangId && 'bg-primary/10 font-medium']}
					onclick={() => pick(g.gudangId)}
				>
					<td class="px-3 py-1.5">{g.gudangId}</td>
					<td class="px-3 py-1.5">{g.namaGudang}</td>
				</tr>
			{:else}
				<tr><td colspan="2" class="px-3 py-4 text-center text-muted-foreground">Tidak ada gudang barang jadi yang aktif.</td></tr>
			{/each}
		</tbody>
	</table>
</section>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Stok Akhir
		{#if gudangName}<span class="font-normal text-muted-foreground normal-case">— {data.gudangId} {gudangName} ({formatNumber(data.result.total)})</span>{/if}
	</h2>
	{#key data.gudangId}
		<DataTable
			pageSizes={[5, 10, 20, 50, 100]}
			{columns}
			rows={data.result.rows}
			page={data.result.page}
			pageSize={data.result.pageSize}
			total={data.result.total}
			totalPages={data.result.totalPages}
			totals={data.result.totals}
			{loadExportRows}
			searchPlaceholder="Cari kode produk, nama produk, prinsipal..."
		>
			{#snippet row(item: StokAkhirRow)}
				<TableRow class="cursor-default">
					<TableCell class="whitespace-nowrap">{item.namaGudang}</TableCell>
					<TableCell class="max-w-[260px] truncate" title={item.namaPrinsipal}>{item.namaPrinsipal}</TableCell>
					<TableCell class="font-medium whitespace-nowrap">{item.produkId}</TableCell>
					<TableCell class="max-w-[420px] truncate" title={item.namaProduk}>{item.namaProduk}</TableCell>
					<TableCell class="text-right tabular-nums">{whole(item.qtyAkhir)}</TableCell>
				</TableRow>
			{/snippet}
		</DataTable>
	{/key}
	<p class="mt-2 text-xs text-muted-foreground">Klik gudang di atas untuk melihat stoknya. Export untuk mengunduh semua baris.</p>
</div>
