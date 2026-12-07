<script lang="ts">
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Printer from '@lucide/svelte/icons/printer';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import type { BarangMasukRow } from '$lib/types/report-inventory';

	/**
	 * LAPORAN BARANG MASUK - LBM (COT ReportINV1 → ReportINV1_LBM0): Cabang, the approved receipts
	 * of the picked month (Pilih Periode) and, under it, the picked receipt's items.
	 */
	let { data } = $props();

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};
	const bulan = (ym: string) => {
		const [y, m] = ym.split('-');
		return `${MONTHS_LONG[Number(m) - 1]} ${y}`;
	};
	const whole = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 0 });

	/** ReportINV1_LBM1 grid1. */
	const columns: DataTableColumn[] = [
		{ key: 'orderId', label: 'No. Transaksi', sortable: true, filter: 'text', hideable: false },
		{ key: 'tglTerima', label: 'Tgl Terima Barang', sortable: true, type: 'date' },
		{ key: 'noPo', label: 'No P.O.', sortable: true, filter: 'text' },
		{ key: 'tglPo', label: 'Tgl P.O.', sortable: true, type: 'date' },
		{ key: 'sjSupplier', label: 'No. Surat Jalan', sortable: true, filter: 'text' },
		{ key: 'namaSupplier', label: 'Nama Supplier', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaGudang', label: 'Gudang Terima', sortable: true, filter: 'text', groupable: true },
		{ key: 'jenisTransaksi', label: 'Jenis P.O', sortable: true, filter: 'text', groupable: true },
		{ key: 'customerName', label: 'Nama Institusi', sortable: true, filter: 'text' }
	];

	const loadExportRows = $derived(exportLoader<BarangMasukRow>('/inventory/report/barang-masuk/export', () => pageState.url.search));

	function go(params: Record<string, string | null>, reset: string[] = []) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		for (const k of reset) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}

	/** A receipt's items (the old linked "Detail Barang" grid) in a popup. */
	let detailOpen = $state(false);
	async function openDetail(item: BarangMasukRow) {
		if (data.selected?.id !== item.id) await go({ lbm: item.id });
		detailOpen = true;
	}

	/* --- Pilih Periode (dialog_periode) ------------------------------------------------------ */
	let periodeOpen = $state(false);
	let periode = $state('');
	let saving = $state(false);
	function openPeriode() {
		periode = data.periode;
		periodeOpen = true;
	}

	let preview = $state<string | null>(null);
	const printUrl = $derived(`/inventory/report/barang-masuk/cetak?periode=${data.periode}`);
</script>

<svelte:head>
	<title>Laporan Barang Masuk — KELANA ERP System</title>
</svelte:head>

<PageHeader title="Laporan Barang Masuk - LBM">
	{#snippet actions()}
		<Button variant="outline" onclick={openPeriode}><CalendarRange /> Pilih Periode</Button>
		<Button variant="outline" onclick={() => (preview = printUrl)}><Printer /> Print Laporan</Button>
		<Button variant="outline" onclick={() => invalidateAll()}><RefreshCw /> Refresh</Button>
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Laporan Barang Masuk
		<span class="font-normal text-muted-foreground normal-case">— Periode {bulan(data.periode)} ({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		{loadExportRows}
		searchPlaceholder="Cari no. transaksi, no. P.O, surat jalan, supplier, gudang, institusi..."
	>
		{#snippet row(item: BarangMasukRow)}
			<TableRow class="cursor-pointer" onclick={() => openDetail(item)}>
				<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>
				<TableCell class="whitespace-nowrap">{tgl(item.tglTerima)}</TableCell>
				<TableCell class="whitespace-nowrap">{item.noPo}</TableCell>
				<TableCell class="whitespace-nowrap">{tgl(item.tglPo)}</TableCell>
				<TableCell class="whitespace-nowrap">{item.sjSupplier}</TableCell>
				<TableCell class="max-w-[240px] truncate" title={item.namaSupplier}>{item.namaSupplier}</TableCell>
				<TableCell class="whitespace-nowrap">{item.namaGudang}</TableCell>
				<TableCell class="whitespace-nowrap">{item.jenisTransaksi}</TableCell>
				<TableCell class="max-w-[320px] truncate" title={item.customerName}>{item.customerName}</TableCell>
			</TableRow>
		{/snippet}
	</DataTable>
</div>

<p class="mt-2 text-xs text-muted-foreground">
	Klik penerimaan untuk melihat barangnya. Print Laporan mencetak semua penerimaan pada periode ini beserta barangnya, seperti di COT.
</p>

<Dialog.Root bind:open={detailOpen} onOpenChange={(o) => !o && go({ lbm: null })}>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(900px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>Detail Barang {data.selected?.orderId ?? ''}</Dialog.Title>
			<Dialog.Description>
				{#if data.selected}{data.selected.namaSupplier} · {tgl(data.selected.tglTerima)} · {data.selected.namaGudang}{#if data.selected.noPo} · P.O {data.selected.noPo}{/if}{/if}
			</Dialog.Description>
		</Dialog.Header>
		<div class="overflow-x-auto rounded-md border">
		<table class="w-full text-sm">
			<thead>
				<tr class="border-b text-left text-xs text-muted-foreground">
					<th class="w-40 px-3 py-1.5 font-normal">Stok#</th>
					<th class="px-3 py-1.5 font-normal">Nama Produk</th>
					<th class="w-32 px-3 py-1.5 text-right font-normal">Qty Terima</th>
				</tr>
			</thead>
			<tbody>
				{#each data.items as it (it.id)}
					<tr class="border-b last:border-0">
						<td class="px-3 py-1.5 whitespace-nowrap">{it.stokId}</td>
						<td class="px-3 py-1.5">{it.namaProduk}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{whole(it.qty)}</td>
					</tr>
				{:else}
					<tr><td colspan="3" class="px-3 py-4 text-center text-muted-foreground">{data.selected ? 'Penerimaan ini tidak punya barang.' : 'Memuat…'}</td></tr>
				{/each}
			</tbody>
			{#if data.items.length}
				<tfoot>
					<tr class="border-t bg-muted/40 font-medium">
						<td colspan="2" class="px-3 py-2">Total</td>
						<td class="px-3 py-2 text-right tabular-nums">{whole(data.totalQty)}</td>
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

<Dialog.Root bind:open={periodeOpen}>
	<Dialog.Content class="sm:max-w-sm">
		<Dialog.Header>
			<Dialog.Title>Pilih Periode</Dialog.Title>
			<Dialog.Description>Tampilkan barang masuk pada bulan ini.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/periode"
			class="grid gap-4"
			use:enhance={() => {
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						periodeOpen = false;
						await go({ periode: (result.data as { periode: string }).periode }, ['page', 'lbm', 'focus']);
					} else {
						toast.error(result.type === 'failure' ? ((result.data?.error as string) ?? 'Terjadi kesalahan.') : 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<div class="grid gap-1.5">
				<Label for="lbm-periode">Periode *</Label>
				<Input id="lbm-periode" name="periode" type="month" bind:value={periode} required />
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (periodeOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<PrintPreviewDialog bind:src={preview} title="Laporan Barang Masuk" />
