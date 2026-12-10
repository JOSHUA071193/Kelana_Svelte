<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import DateField from '$lib/components/shared/date-field.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Eye from '@lucide/svelte/icons/eye';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import { STATUS_KEMBALI, type Faktur } from '$lib/types/faktur-penjualan';

	let { data } = $props();

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};
	const money = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	const kembali = (v: string) => STATUS_KEMBALI.find((o) => o.value === v)?.label ?? v;

	/** tFakturSales1 grid1. */
	const columns: DataTableColumn[] = [
		{ key: 'buktiId', label: 'Faktur#', sortable: true, filter: 'text', hideable: false },
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'buktiReff', label: 'Surat Jalan', sortable: true, filter: 'text' },
		{ key: 'orderReff', label: 'Sales Order', sortable: true, filter: 'text' },
		{ key: 'tglJthTempo', label: 'Jth. Tempo', sortable: true, type: 'date' },
		{ key: 'customerId', label: 'Customer ID#', sortable: true, filter: 'text' },
		{ key: 'customerName', label: 'Nama Customer', sortable: true, filter: 'text' },
		{ key: 'namaSalesman', label: 'Nama Salesman', sortable: true, filter: 'text', groupable: true },
		{ key: 'ppn', label: '% PPN', sortable: true, type: 'number', align: 'right' },
		{ key: 'currId', label: 'Curr. ID#', sortable: true, filter: 'text' },
		{ key: 'totalKotor', label: 'Total Kotor', sortable: true, type: 'number', align: 'right', aggregate: 'sum', format: (v) => money(Number(v)) },
		{ key: 'totalPotongan', label: 'Potongan', sortable: true, type: 'number', align: 'right', aggregate: 'sum', format: (v) => money(Number(v)) },
		{ key: 'totalPPN', label: 'Total PPN', sortable: true, type: 'number', align: 'right', aggregate: 'sum', format: (v) => money(Number(v)) },
		{ key: 'totalNetto', label: 'Total Netto', sortable: true, type: 'number', align: 'right', aggregate: 'sum', format: (v) => money(Number(v)) },
		{ key: 'statusKembali', label: 'Status Kembali', sortable: true, filter: 'select', filterOptions: STATUS_KEMBALI, format: (v) => kembali(String(v ?? '')) }
	];

	const loadExportRows = exportLoader<Faktur>('/sales/faktur/export', () => pageState.url.search);

	function go(params: Record<string, string | null>, reset: string[] = []) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		for (const k of reset) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}

	/* --- Get Data (dialog_tgl_tgl) ------------------------------------------------------------ */
	let rangeOpen = $state(false);
	let dari = $state('');
	let sampai = $state('');
	let saving = $state(false);
	function openRange() {
		dari = data.range.dari;
		sampai = data.range.sampai;
		rangeOpen = true;
	}

	/* --- Detail popup ------------------------------------------------------------------------- */
	let detailOpen = $state(false);
	async function openDetail(item: Faktur) {
		if (data.arId !== item.id) await go({ ar: item.id });
		detailOpen = true;
	}
	/** The popup's invoice is only in the URL while the popup is open. */
	const closeDetail = (open: boolean) => {
		if (!open && data.arId) go({ ar: null });
	};
	const lineTotal = (k: 'qty' | 'kotor' | 'pot' | 'netto') => data.lines.reduce((a, l) => a + l[k], 0);
</script>

<svelte:head>
	<title>Faktur Penjualan — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet detailTable()}
	<div class="overflow-auto rounded-md border">
		<table class="w-full text-sm">
			<thead class="bg-background">
				<tr class="border-b text-left text-muted-foreground">
					<th class="px-3 py-2 font-medium">Stok#</th>
					<th class="px-3 py-2 font-medium">Nama Produk</th>
					<th class="px-3 py-2 font-medium">Sat Kecil</th>
					<th class="px-3 py-2 text-right font-medium">Qty</th>
					<th class="px-3 py-2 text-right font-medium">Harga Terkecil</th>
					<th class="px-3 py-2 text-right font-medium">Total Kotor</th>
					<th class="px-3 py-2 text-right font-medium">Total Potongan</th>
					<th class="px-3 py-2 text-right font-medium">Total Netto</th>
					<th class="px-3 py-2 font-medium">Keluar dari Gudang#</th>
					<th class="px-3 py-2 font-medium">Nama Prinsipal</th>
				</tr>
			</thead>
			<tbody>
				{#each data.lines as l (l.id)}
					<tr class="border-b last:border-0">
						<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.stokId}</td>
						<td class="max-w-[340px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
						<td class="px-3 py-1.5">{l.satKecil}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{money(l.hrg)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{money(l.kotor)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{money(l.pot)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{money(l.netto)}</td>
						<td class="px-3 py-1.5 whitespace-nowrap">{l.gudangId}</td>
						<td class="max-w-[220px] truncate px-3 py-1.5" title={l.namaPrinsipal}>{l.namaPrinsipal}</td>
					</tr>
				{:else}
					<tr><td colspan="10" class="px-3 py-6 text-center text-muted-foreground">{data.arId ? 'Tidak ada item.' : 'Pilih faktur di atas.'}</td></tr>
				{/each}
			</tbody>
			{#if data.lines.length}
				<tfoot>
					<tr class="bg-muted/40 font-medium">
						<td class="px-3 py-2" colspan="3">Total</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineTotal('qty'))}</td>
						<td></td>
						<td class="px-3 py-2 text-right tabular-nums">{money(lineTotal('kotor'))}</td>
						<td class="px-3 py-2 text-right tabular-nums">{money(lineTotal('pot'))}</td>
						<td class="px-3 py-2 text-right tabular-nums">{money(lineTotal('netto'))}</td>
						<td colspan="2"></td>
					</tr>
				</tfoot>
			{/if}
		</table>
	</div>
{/snippet}

<PageHeader title="Faktur Penjualan">
	{#snippet actions()}
		<Button variant="outline" onclick={openRange}><CalendarRange /> Get Data</Button>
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
		Daftar Faktur Penjualan
		<span class="font-normal text-muted-foreground normal-case">— {tgl(data.range.dari)} s/d {tgl(data.range.sampai)} ({formatNumber(data.result.total)})</span>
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
		searchPlaceholder="Cari faktur, surat jalan, sales order, customer, salesman..."
	>
		{#snippet row(item: Faktur)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow
							{...props}
							ondblclick={() => openDetail(item)}
							data-state={data.arId === item.id ? 'selected' : undefined}
							class="cursor-default"
						>
							<TableCell class="font-medium whitespace-nowrap">{item.buktiId}</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.buktiReff}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(item.tglJthTempo)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.customerId}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={item.customerName}>{item.customerName}</TableCell>
							<TableCell>{item.namaSalesman}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.ppn)}</TableCell>
							<TableCell>{item.currId}</TableCell>
							<TableCell class="text-right tabular-nums">{money(item.totalKotor)}</TableCell>
							<TableCell class="text-right tabular-nums">{money(item.totalPotongan)}</TableCell>
							<TableCell class="text-right tabular-nums">{money(item.totalPPN)}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{money(item.totalNetto)}</TableCell>
							<TableCell class="whitespace-nowrap">{kembali(item.statusKembali)}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openDetail(item)}><Eye /> Lihat Detail</ContextMenu.Item>
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		Faktur penjualan pada rentang tanggal di atas (Get Data untuk mengganti). Klik kanan → Lihat Detail, atau klik dua kali untuk melihat item faktur.
	</p>
</div>

<Dialog.Root bind:open={detailOpen} onOpenChange={closeDetail}>
	<Dialog.Content class="max-h-[92vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>Faktur {data.selected?.buktiId ?? ''}</Dialog.Title>
			<Dialog.Description>
				{#if data.selected}
					{data.selected.customerName} · {tgl(data.selected.tgl)} · Jth. tempo {tgl(data.selected.tglJthTempo)} · SJ {data.selected.buktiReff} · SO {data.selected.orderReff}
				{/if}
			</Dialog.Description>
		</Dialog.Header>
		{#if data.selected}
			{@const f = data.selected}
			<div class="grid min-w-0 gap-4">
				<div class="grid gap-3 text-sm sm:grid-cols-4">
					{#each [['Total Kotor', f.totalKotor], ['Potongan', f.totalPotongan], ['Total PPN', f.totalPPN], ['Total Netto', f.totalNetto]] as [label, value] (label)}
						<div class="rounded-md border px-3 py-2">
							<div class="text-xs text-muted-foreground">{label}</div>
							<div class="text-right font-medium tabular-nums">{f.currId} {money(Number(value))}</div>
						</div>
					{/each}
				</div>
				{@render detailTable()}
			</div>
		{/if}
		<Dialog.Footer>
			<Button
				variant="outline"
				onclick={() => {
					detailOpen = false;
					closeDetail(false);
				}}>Tutup</Button
			>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={rangeOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Get Data</Dialog.Title>
			<Dialog.Description>Tampilkan faktur penjualan pada rentang tanggal ini.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/getData"
			class="grid gap-4"
			use:enhance={() => {
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const r = result.data as { dari: string; sampai: string };
						rangeOpen = false;
						await go({ dari: r.dari, sampai: r.sampai, ar: null }, ['page', 'focus']);
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="grid gap-1.5">
					<Label for="fk-dari">Tanggal Awal *</Label>
					<DateField id="fk-dari" name="dari" bind:value={dari} required />
				</div>
				<div class="grid gap-1.5">
					<Label for="fk-sampai">Tanggal Akhir *</Label>
					<DateField id="fk-sampai" name="sampai" bind:value={sampai} required />
				</div>
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (rangeOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Get Data
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
