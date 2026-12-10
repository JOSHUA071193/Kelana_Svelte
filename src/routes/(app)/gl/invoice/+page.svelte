<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Calculator from '@lucide/svelte/icons/calculator';
	import Printer from '@lucide/svelte/icons/printer';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import { hitungInvoice, type GlInvoice, type GlInvoiceTab } from '$lib/types/gl-invoice';

	let { data } = $props();

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};

	const TABS: { value: GlInvoiceTab; label: string }[] = [
		{ value: 'proses', label: 'Proses Invoice' },
		{ value: 'cetak', label: 'Cetak Invoice' }
	];

	const money = (key: string, label: string): DataTableColumn => ({ key, label, sortable: true, type: 'number', align: 'right', aggregate: 'sum' });
	/** tInvoice1 grid1 / tInvoice1_Cetak grid1 (the latter with Total DPP). */
	const columns = $derived<DataTableColumn[]>([
		{ key: 'tgl', label: 'Tgl Sales', sortable: true, type: 'date' },
		{ key: 'buktiId', label: 'Invoice No.', sortable: true, filter: 'text', hideable: false },
		{ key: 'buktiReff', label: 'No. Surat Jalan', sortable: true, filter: 'text' },
		{ key: 'customerName', label: 'Customer Name', sortable: true, filter: 'text' },
		money('totalKotor', 'Total Kotor'),
		money('totalPotongan', 'Total Potongan'),
		money('totalOngkir', 'Total Ongkir'),
		...(data.tab === 'cetak' ? [money('totalDpp', 'Total DPP')] : []),
		money('totalPpn', 'Total PPN'),
		money('totalNetto', 'Total Netto')
	]);

	const loadExportRows = exportLoader<GlInvoice>('/gl/invoice/export', () => pageState.url.search);

	function go(params: Record<string, string | null>) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		return goto(url, { keepFocus: true, noScroll: true });
	}
	const switchTab = (t: GlInvoiceTab) => goto(t === 'proses' ? '/gl/invoice' : '/gl/invoice?tab=cetak', { keepFocus: true, noScroll: true });
	const select = (item: GlInvoice) => (data.selected?.id === item.id ? undefined : go({ ar: item.id }));

	const lineSum = $derived({
		pot: data.lines.reduce((a, l) => a + l.pot, 0),
		netto: data.lines.reduce((a, l) => a + l.netto, 0)
	});

	/* --- Proses Invoice (dialog_Invoice) ------------------------------------------------------ */
	let prosesOpen = $state(false);
	let target = $state<GlInvoice | null>(null);
	/** A number input's bound value: a number, or null while empty. */
	let ongkir = $state<number | null>(0);
	let busy = $state(false);
	const ongkirOk = $derived(typeof ongkir === 'number' && Number.isSafeInteger(ongkir) && ongkir >= 0);
	const hasil = $derived(target && ongkirOk ? hitungInvoice(target.totalKotor, target.totalPotongan, ongkir as number, target.ppn) : null);
	function openProses(item: GlInvoice) {
		target = item;
		ongkir = item.totalOngkir;
		prosesOpen = true;
	}
	const afterProses = () => {
		busy = true;
		return async ({ result }: { result: { type: string; data?: Record<string, unknown> } }) => {
			busy = false;
			if (result.type === 'success') {
				prosesOpen = false;
				toast.success(String(result.data?.message ?? 'Berhasil.'));
				await go({ ar: null });
			} else if (result.type === 'failure') {
				toast.error(String(result.data?.error ?? 'Terjadi kesalahan.'));
				await invalidateAll();
			}
		};
	};

	/* --- Cetak Invoice (rpt_fin_CetakInvoice) ------------------------------------------------- */
	let printSrc = $state<string | null>(null);
	let printTitle = $state('');
	function cetak(item: GlInvoice) {
		printTitle = `Invoice ${item.buktiId}`;
		printSrc = `/gl/invoice/cetak/${encodeURIComponent(item.id)}`;
	}

	const action = (item: GlInvoice) => (data.tab === 'proses' ? openProses(item) : cetak(item));
</script>

<svelte:head>
	<title>Invoice — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Invoice">
	{#snippet actions()}
		{#if data.selected}
			{@const sel = data.selected}
			{#if data.tab === 'proses'}
				<Button onclick={() => openProses(sel)}><Calculator /> Proses Invoice</Button>
			{:else}
				<Button onclick={() => cetak(sel)}><Printer /> Cetak Invoice</Button>
			{/if}
		{/if}
		<Button variant="outline" onclick={() => invalidateAll()}><RefreshCw /> Refresh</Button>
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<div class="mt-2 flex border-b">
	{#each TABS as t (t.value)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.value ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.value)}>{t.label}</button
		>
	{/each}
</div>

<MemberPanel member={data.member} />

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Daftar Invoice
		<span class="font-normal text-muted-foreground normal-case">
			— {data.tab === 'proses' ? 'belum diproses' : 'sudah diproses'} ({formatNumber(data.result.total)})
		</span>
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
		searchPlaceholder="Cari invoice, surat jalan, customer..."
	>
		{#snippet row(item: GlInvoice)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow
							{...props}
							onclick={() => select(item)}
							ondblclick={() => action(item)}
							data-state={data.selected?.id === item.id ? 'selected' : undefined}
							class="cursor-default"
						>
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="font-medium whitespace-nowrap">{item.buktiId}</TableCell>
							<TableCell class="whitespace-nowrap">{item.buktiReff}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={item.customerName}>{item.customerName}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalKotor)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalPotongan)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalOngkir)}</TableCell>
							{#if data.tab === 'cetak'}<TableCell class="text-right tabular-nums">{formatNumber(item.totalDpp)}</TableCell>{/if}
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalPpn)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalNetto)}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if data.tab === 'proses'}
						<ContextMenu.Item onSelect={() => openProses(item)}><Calculator /> Proses Invoice</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => cetak(item)}><Printer /> Cetak Invoice</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if data.tab === 'proses'}
			Invoice yang Total Netto dan Total PPN-nya masih 0. Klik untuk melihat item; klik dua kali atau klik kanan untuk Proses Invoice (isi Total Ongkir).
		{:else}
			Invoice yang sudah diproses. Klik untuk melihat item; klik dua kali atau klik kanan untuk Cetak Invoice.
		{/if}
	</p>
</div>

<div class="mt-6">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Detail
		{#if data.selected}<span class="font-normal text-muted-foreground normal-case">— {data.selected.buktiId} · {data.selected.customerName}</span>{/if}
	</h2>
	<div class="overflow-auto rounded-md border">
		<table class="w-full text-sm">
			<thead class="bg-background">
				<tr class="border-b text-left text-muted-foreground">
					<th class="px-3 py-2 font-medium">Stok#</th>
					<th class="px-3 py-2 font-medium">Nama Produk</th>
					<th class="px-3 py-2 text-right font-medium">Qty</th>
					<th class="px-3 py-2 text-right font-medium">Harga Kecil</th>
					<th class="px-3 py-2 text-right font-medium">Potongan</th>
					<th class="px-3 py-2 text-right font-medium">Total</th>
				</tr>
			</thead>
			<tbody>
				{#each data.lines as l (l.id)}
					<tr class="border-b last:border-0">
						<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.stokId}</td>
						<td class="max-w-[420px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.hrgKecil)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.netto)}</td>
					</tr>
				{:else}
					<tr>
						<td colspan="6" class="px-3 py-6 text-center text-muted-foreground">
							{data.selected ? 'Tidak ada item.' : 'Pilih invoice di atas untuk melihat itemnya.'}
						</td>
					</tr>
				{/each}
			</tbody>
			{#if data.lines.length}
				<tfoot>
					<tr class="bg-muted/40 font-medium">
						<td class="px-3 py-2" colspan="4">Total</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineSum.pot)}</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineSum.netto)}</td>
					</tr>
				</tfoot>
			{/if}
		</table>
	</div>
</div>

<Dialog.Root bind:open={prosesOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Invoice</Dialog.Title>
			<Dialog.Description>Isi Total Ongkir; Total DPP, Total PPN dan Total Netto dihitung darinya.</Dialog.Description>
		</Dialog.Header>
		{#if target}
			<form method="POST" action="?/proses" class="grid gap-4" use:enhance={afterProses}>
				<input type="hidden" name="arId" value={target.id} />
				<dl class="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1.5 text-sm">
					<dt class="text-muted-foreground">Tgl Invoice</dt>
					<dd>{tgl(target.tgl)}</dd>
					<dt class="text-muted-foreground">No. Invoice</dt>
					<dd class="font-medium">{target.buktiId}</dd>
					<dt class="text-muted-foreground">Nama Customer</dt>
					<dd>{target.customerName}</dd>
					<dt class="text-muted-foreground">Total Kotor</dt>
					<dd class="text-right tabular-nums">{formatNumber(target.totalKotor)}</dd>
					<dt class="text-muted-foreground">Total Potongan</dt>
					<dd class="text-right tabular-nums">{formatNumber(target.totalPotongan)}</dd>
				</dl>
				<div class="grid grid-cols-[9rem_1fr] items-center gap-x-3">
					<Label for="inv-ongkir">Total Ongkir *</Label>
					<Input id="inv-ongkir" name="totalOngkir" type="number" min="0" step="1" class="text-right" bind:value={ongkir} required />
				</div>
				<dl class="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1.5 text-sm">
					<dt class="text-muted-foreground">PPN %</dt>
					<dd class="text-right tabular-nums">{formatNumber(target.ppn)}</dd>
					<dt class="text-muted-foreground">Total PPN</dt>
					<dd class="text-right tabular-nums">{hasil ? formatNumber(hasil.totalPpn) : ''}</dd>
					<dt class="text-muted-foreground">Total DPP</dt>
					<dd class="text-right tabular-nums">{hasil ? formatNumber(hasil.totalDpp) : ''}</dd>
					<dt class="font-medium">Total Netto</dt>
					<dd class="text-right font-medium tabular-nums">{hasil ? formatNumber(hasil.totalNetto) : ''}</dd>
				</dl>
				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (prosesOpen = false)} disabled={busy}>Batal</Button>
					<Button type="submit" disabled={busy || !ongkirOk}>
						{#if busy}<LoaderCircle class="animate-spin" />{/if}
						Proses Invoice
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<PrintPreviewDialog bind:src={printSrc} title={printTitle} />
