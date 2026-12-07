<script lang="ts">
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import DateField from '$lib/components/shared/date-field.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Printer from '@lucide/svelte/icons/printer';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import type { DaftarSoLine } from '$lib/types/report-sales';

	let { data } = $props();

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};
	const money = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	const whole = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 0 });

	/** The report's columns, plus Customer and Salesman, which the procedure returns too. */
	const columns: DataTableColumn[] = [
		{ key: 'tgl', label: 'Tgl', sortable: true, type: 'date', hideable: false },
		{ key: 'orderId', label: 'No. Order', sortable: true, filter: 'text', groupable: true, hideable: false },
		{ key: 'orderReff', label: 'Order Reff.', sortable: true, filter: 'text' },
		{ key: 'ppn', label: 'PPN', sortable: true, type: 'number', align: 'right' },
		{ key: 'customerName', label: 'Customer', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaSalesman', label: 'Salesman', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaPrinsipal', label: 'Nama Prinsipal', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaProduk', label: 'Nama Produk', sortable: true, filter: 'text' },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' },
		{ key: 'hrgKecil', label: 'Harga Satuan', sortable: true, type: 'number', align: 'right', format: (v) => money(Number(v)) },
		{ key: 'qty', label: 'Qty', sortable: true, type: 'number', align: 'right', aggregate: 'sum', format: (v) => whole(Number(v)) },
		{ key: 'kotor', label: 'Bruto', sortable: true, type: 'number', align: 'right', aggregate: 'sum', format: (v) => whole(Number(v)) },
		{ key: 'pot', label: 'Potongan', sortable: true, type: 'number', align: 'right', aggregate: 'sum', format: (v) => whole(Number(v)) },
		{ key: 'netto', label: 'Netto', sortable: true, type: 'number', align: 'right', aggregate: 'sum', format: (v) => whole(Number(v)) },
		{ key: 'currId', label: 'Mata Uang', sortable: true, filter: 'text' }
	];

	const loadExportRows = $derived(exportLoader<DaftarSoLine>('/sales/report/daftar-so/export', () => pageState.url.search));

	function go(params: Record<string, string | null>, reset: string[] = []) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		for (const k of reset) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}

	/* --- Retrieve (dialog_tgl_tgl) ------------------------------------------------------------- */
	let rangeOpen = $state(false);
	let dari = $state('');
	let sampai = $state('');
	let saving = $state(false);
	function openRange() {
		dari = data.range.dari;
		sampai = data.range.sampai;
		rangeOpen = true;
	}

	let preview = $state<string | null>(null);
	const printUrl = $derived(`/sales/report/daftar-so/cetak?dari=${data.range.dari}&sampai=${data.range.sampai}`);
</script>

<svelte:head>
	<title>Daftar Sales Order — KELANA ERP System</title>
</svelte:head>

<PageHeader title="Daftar Sales Order">
	{#snippet actions()}
		<Button variant="outline" onclick={openRange}><CalendarRange /> Retrieve</Button>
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
		Daftar Penjualan
		<span class="font-normal text-muted-foreground normal-case">
			— Periode {tgl(data.range.dari)} s/d {tgl(data.range.sampai)} ({formatNumber(data.result.orders)} SO, {formatNumber(data.result.total)} baris)
		</span>
	</h2>
	<DataTable
		pageSizes={[20, 50, 100, 200]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		totals={data.result.totals}
		{loadExportRows}
		searchPlaceholder="Cari order, customer, salesman, prinsipal, produk..."
	>
		{#snippet row(item: DaftarSoLine)}
			<TableRow class="cursor-default">
				<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
				<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>
				<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
				<TableCell class="text-right tabular-nums">{money(item.ppn)}</TableCell>
				<TableCell class="max-w-[220px] truncate" title={item.customerName}>{item.customerName}</TableCell>
				<TableCell class="whitespace-nowrap">{item.namaSalesman}</TableCell>
				<TableCell class="max-w-[200px] truncate" title={item.namaPrinsipal}>{item.namaPrinsipal}</TableCell>
				<TableCell class="max-w-[280px] truncate" title={item.namaProduk}>{item.namaProduk}</TableCell>
				<TableCell class="max-w-[220px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
				<TableCell class="text-right tabular-nums">{money(item.hrgKecil)}</TableCell>
				<TableCell class="text-right tabular-nums">{whole(item.qty)}</TableCell>
				<TableCell class="text-right tabular-nums">{whole(item.kotor)}</TableCell>
				<TableCell class="text-right tabular-nums">{whole(item.pot)}</TableCell>
				<TableCell class="text-right font-medium tabular-nums">{whole(item.netto)}</TableCell>
				<TableCell>{item.currId}</TableCell>
			</TableRow>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		Sales Order yang sudah diproses (MANUAL / KONTRAK) pada periode di atas, satu baris per barang. Retrieve untuk mengganti periode;
		Print Laporan mencetak laporan per SO seperti di COT.
	</p>
</div>

<Dialog.Root bind:open={rangeOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Retrieve</Dialog.Title>
			<Dialog.Description>Simpan periode lalu buka laporan Daftar Penjualan.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/retrieve"
			class="grid gap-4"
			use:enhance={() => {
				saving = true;
				// Like COT, Retrieve also opens the report: in the print-preview popup once the period is saved.
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const r = result.data as { dari: string; sampai: string };
						rangeOpen = false;
						preview = `/sales/report/daftar-so/cetak?dari=${r.dari}&sampai=${r.sampai}`;
						await go({ dari: r.dari, sampai: r.sampai }, ['page']);
					} else {
						toast.error(result.type === 'failure' ? ((result.data?.error as string) ?? 'Terjadi kesalahan.') : 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="grid gap-1.5">
					<Label for="rs-dari">Tanggal Awal *</Label>
					<DateField id="rs-dari" name="dari" bind:value={dari} required />
				</div>
				<div class="grid gap-1.5">
					<Label for="rs-sampai">Tanggal Akhir *</Label>
					<DateField id="rs-sampai" name="sampai" bind:value={sampai} required />
				</div>
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (rangeOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Retrieve
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<PrintPreviewDialog bind:src={preview} title="Daftar Penjualan" />
