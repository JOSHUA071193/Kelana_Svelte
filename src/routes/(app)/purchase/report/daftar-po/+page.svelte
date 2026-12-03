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
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import { STATUS_PO, type DaftarPoRow } from '$lib/types/report-purchase';

	/**
	 * LAPORAN PURCHASE ORDER (COT ReportPUR1 → ReportPUR0): Cabang, Daftar P.O for the picked month
	 * (Pilih Periode) and, under it, the picked PO's items with what has been received.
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

	/** ReportPUR2 grid1. */
	const columns: DataTableColumn[] = [
		{ key: 'tgl', label: 'Tanggal Dibuat', sortable: true, type: 'date' },
		{ key: 'orderId', label: 'Nomor P.O', sortable: true, filter: 'text', hideable: false },
		{ key: 'jenisTransaksi', label: 'Jenis P.O', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaPrinsipal', label: 'Nama Prinsipal', sortable: true, filter: 'text', groupable: true },
		{ key: 'customerName', label: 'Nama Institusi', sortable: true, filter: 'text' },
		{ key: 'statusSelesai', label: 'Status Selesai', sortable: true, align: 'center', format: (v) => (v ? 'Ya' : 'Tidak') },
		{ key: 'statusPo', label: 'Status P.O.', sortable: true, filter: 'select', filterOptions: [...STATUS_PO], groupable: true }
	];

	const loadExportRows = $derived(exportLoader<DaftarPoRow>('/purchase/report/daftar-po/export', () => pageState.url.search));

	function go(params: Record<string, string | null>, reset: string[] = []) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		for (const k of reset) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}

	/** Picking a PO shows its items below (the old linked "Barang" grid). */
	function pick(item: DaftarPoRow) {
		if (data.selected?.id !== item.id) go({ po: item.id });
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
	const printUrl = $derived(`/purchase/report/daftar-po/cetak?periode=${data.periode}`);
	const badge = (s: string) =>
		s === 'Open' ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : s === 'Force Closing' ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
</script>

<svelte:head>
	<title>Daftar Purchase Order — KELANA ERP System</title>
</svelte:head>

<PageHeader title="Laporan Purchase Order">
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
		Daftar Purchase Order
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
		searchPlaceholder="Cari nomor P.O, jenis, prinsipal, institusi..."
	>
		{#snippet row(item: DaftarPoRow)}
			<TableRow class="cursor-pointer" data-state={data.selected?.id === item.id ? 'selected' : undefined} onclick={() => pick(item)}>
				<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
				<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>
				<TableCell class="whitespace-nowrap">{item.jenisTransaksi}</TableCell>
				<TableCell class="max-w-[240px] truncate" title={item.namaPrinsipal}>{item.namaPrinsipal}</TableCell>
				<TableCell class="max-w-[320px] truncate" title={item.customerName}>{item.customerName}</TableCell>
				<TableCell class="text-center">
					{#if item.statusSelesai}<Check class="mx-auto size-4 text-emerald-600" />{/if}
				</TableCell>
				<TableCell><span class={['rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap', badge(item.statusPo)]}>{item.statusPo}</span></TableCell>
			</TableRow>
		{/snippet}
	</DataTable>
</div>

<section class="mt-4 overflow-hidden rounded-md border">
	<div class="border-b bg-muted/40 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
		Barang
		{#if data.selected}<span class="font-normal normal-case">— {data.selected.orderId} · {data.selected.namaPrinsipal}</span>{/if}
	</div>
	<div class="overflow-x-auto">
		<table class="w-full text-sm">
			<thead>
				<tr class="border-b text-left text-xs text-muted-foreground">
					<th class="w-40 px-3 py-1.5 font-normal">Kode Produk</th>
					<th class="px-3 py-1.5 font-normal">Nama Produk</th>
					<th class="w-28 px-3 py-1.5 text-right font-normal">Qty PO</th>
					<th class="w-28 px-3 py-1.5 text-right font-normal">Qty Terima</th>
					<th class="w-28 px-3 py-1.5 text-right font-normal">Qty Sisa</th>
				</tr>
			</thead>
			<tbody>
				{#each data.items as it (it.id)}
					<tr class="border-b last:border-0">
						<td class="px-3 py-1.5 whitespace-nowrap">{it.stokId}</td>
						<td class="px-3 py-1.5">{it.namaProduk}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{whole(it.qtyPo)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{whole(it.qtyTerima)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{whole(it.qtySisa)}</td>
					</tr>
				{:else}
					<tr><td colspan="5" class="px-3 py-4 text-center text-muted-foreground">{data.selected ? 'P.O ini tidak punya barang.' : 'Belum ada P.O pada periode ini.'}</td></tr>
				{/each}
			</tbody>
			{#if data.items.length}
				<tfoot>
					<tr class="border-t bg-muted/40 font-medium">
						<td colspan="2" class="px-3 py-2">Total</td>
						<td class="px-3 py-2 text-right tabular-nums">{whole(data.itemTotals.qtyPo)}</td>
						<td class="px-3 py-2 text-right tabular-nums">{whole(data.itemTotals.qtyTerima)}</td>
						<td class="px-3 py-2 text-right tabular-nums">{whole(data.itemTotals.qtySisa)}</td>
					</tr>
				</tfoot>
			{/if}
		</table>
	</div>
</section>
<p class="mt-2 text-xs text-muted-foreground">
	Klik P.O untuk melihat barangnya. Print Laporan mencetak semua P.O pada periode ini beserta barangnya, seperti di COT.
</p>

<Dialog.Root bind:open={periodeOpen}>
	<Dialog.Content class="sm:max-w-sm">
		<Dialog.Header>
			<Dialog.Title>Pilih Periode</Dialog.Title>
			<Dialog.Description>Tampilkan Purchase Order pada bulan ini.</Dialog.Description>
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
						await go({ periode: (result.data as { periode: string }).periode }, ['page', 'po', 'focus']);
					} else {
						toast.error(result.type === 'failure' ? ((result.data?.error as string) ?? 'Terjadi kesalahan.') : 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<div class="grid gap-1.5">
				<Label for="po-periode">Periode *</Label>
				<Input id="po-periode" name="periode" type="month" bind:value={periode} required />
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

<PrintPreviewDialog bind:src={preview} title="Daftar Purchase Order" />
