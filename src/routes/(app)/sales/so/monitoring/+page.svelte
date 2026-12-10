<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { tick } from 'svelte';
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
	import Eye from '@lucide/svelte/icons/eye';
	import Send from '@lucide/svelte/icons/send';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import Undo from '@lucide/svelte/icons/undo-2';
	import { formatNumber } from '$lib/format';
	import { STATUS_PROSES_LINE, STATUS_PROSES_MONITORING, statusLabel, type SalesOrder, type SoLine } from '$lib/types/sales-order';

	let { data } = $props();

	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(m) - 1]}-${y}`;
	};

	/** tSalesOrderMonitoring1 grid1. */
	const columns: DataTableColumn[] = [
		{ key: 'statusProses', label: 'Status Proses', sortable: true, filter: 'select', filterOptions: STATUS_PROSES_MONITORING, groupable: true, hideable: false },
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'customerId', label: 'Customer ID#', sortable: true, filter: 'text' },
		{ key: 'customerName', label: 'Customer Name', sortable: true, filter: 'text' },
		{ key: 'salesmanId', label: 'Salesman ID#', sortable: true, filter: 'text' },
		{ key: 'namaSalesman', label: 'Nama Salesman', sortable: true, filter: 'text', groupable: true },
		{ key: 'currId', label: 'Curr ID#', sortable: true, filter: 'text' },
		{ key: 'ppn', label: '% PPN', sortable: true, type: 'number', align: 'right' },
		{ key: 'pot', label: '% Pot. Tambahan', sortable: true, type: 'number', align: 'right' },
		{ key: 'totalQty', label: 'Total Qty', sortable: true, type: 'number', align: 'right' },
		{ key: 'totalKotor', label: 'Total Kotor', sortable: true, type: 'number', align: 'right' },
		{ key: 'totalPotongan', label: 'Total Potongan', sortable: true, type: 'number', align: 'right' },
		{ key: 'totalNetto', label: 'Total Netto', sortable: true, type: 'number', align: 'right' }
	];

	function go(params: Record<string, string | null>) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		return goto(url, { keepFocus: true, noScroll: true });
	}
	const selectSo = (id: string) => (data.soId === id ? undefined : go({ so: id }));

	/* --- Review (editForm1, read-only) ---------------------------------------------------------- */
	let reviewOpen = $state(false);
	async function openReview(item: SalesOrder) {
		if (data.soId !== item.id) await go({ so: item.id });
		reviewOpen = true;
	}

	/* --- Reproses Surat Jalan / Lost Order (order or one line) --------------------------------- */
	type Pending =
		| { action: 'reproses' | 'lostOrder'; so: SalesOrder }
		| { action: 'lineLost'; so: SalesOrder; line: SoLine; lost: boolean };
	let pending = $state<Pending | null>(null);
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();

	function ask(p: Pending) {
		pending = p;
		confirmOpen = true;
	}
	/** Taking a line back needs no confirmation. */
	async function lineLost(line: SoLine, lost: boolean) {
		if (!data.selected) return;
		const p: Pending = { action: 'lineLost', so: data.selected, line, lost };
		if (lost) return ask(p);
		pending = p;
		await tick();
		actionForm?.requestSubmit();
	}

	const confirmText = $derived.by(() => {
		const p = pending;
		if (!p) return { title: '', description: '', label: '' };
		if (p.action === 'lineLost')
			return {
				title: 'Lost Order untuk item ini?',
				description: `${p.line.produkId} — ${p.line.namaProduk} (qty ${formatNumber(p.line.qty)}) tidak ikut dikirim. Item lain tetap diproses setelah Reproses Surat Jalan.`,
				label: 'Lost Order'
			};
		const so = `SO ${p.so.orderId} — ${p.so.customerName}`;
		if (p.action === 'reproses')
			return { title: 'Yakin mau diproses?', description: `${so} (${statusLabel(STATUS_PROSES_MONITORING, p.so.statusProses)}) dikirim lagi ke proses Surat Jalan. Item yang Lost Order tidak ikut.`, label: 'Proses' };
		return { title: 'Lost Order untuk SO ini?', description: `${so} ditandai Lost Order: keluar dari monitoring dan tidak akan dibuatkan Surat Jalan.`, label: 'Lost Order' };
	});
	const doneText = (p: Pending) => {
		if (p.action === 'lineLost') return p.lost ? 'Item ditandai Lost Order.' : 'Lost Order item dibatalkan.';
		return p.action === 'reproses' ? 'Proses Dokumen ini berhasil.' : 'SO ditandai Lost Order.';
	};

	const detailTotal = (k: 'qty' | 'kotor' | 'pot' | 'netto') => data.lines.reduce((a, l) => a + l[k], 0);
	const statusClass = (v: number) =>
		v === 3 || v === 4 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400' : v === 7 ? 'bg-destructive/15 text-destructive' : 'bg-sky-500/15 text-sky-700 dark:text-sky-400';
</script>

<svelte:head>
	<title>Monitoring Proses Sales Order — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

{#snippet detailTable()}
	<div class="overflow-auto rounded-md border">
		<table class="w-full text-sm">
			<thead class="bg-background">
				<tr class="border-b text-left text-muted-foreground">
					<th class="px-3 py-2 font-medium">Produk ID#</th>
					<th class="px-3 py-2 font-medium">Nama Produk</th>
					<th class="px-3 py-2 text-right font-medium">Total Qty</th>
					<th class="px-3 py-2 font-medium">Satuan Kecil</th>
					<th class="px-3 py-2 text-right font-medium">Harga Satuan</th>
					<th class="px-3 py-2 text-right font-medium">Kotor</th>
					<th class="px-3 py-2 text-right font-medium">Potongan</th>
					<th class="px-3 py-2 text-right font-medium">Netto</th>
					<th class="px-3 py-2 font-medium">Status Proses</th>
				</tr>
			</thead>
			<tbody>
				{#each data.lines as l (l.id)}
					{@const lost = l.statusProses === 8}
					<ContextMenu.Root>
						<ContextMenu.Trigger>
							{#snippet child({ props })}
								<tr {...props} class={['cursor-default border-b last:border-0 hover:bg-muted/50', lost && 'bg-muted/30 text-muted-foreground']}>
									<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.produkId}</td>
									<td class="max-w-[360px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
									<td class="px-3 py-1.5">{l.satKecil}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.hrg)}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.kotor)}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot)}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.netto)}</td>
									<td class={['px-3 py-1.5 whitespace-nowrap',l.statusProses === 1 ? 'text-muted-foreground' : 'font-medium text-destructive']}>
										{statusLabel(STATUS_PROSES_LINE, l.statusProses)}
									</td>
								</tr>
							{/snippet}
						</ContextMenu.Trigger>
						<ContextMenu.Content>
							{#if lost}
								<ContextMenu.Item onSelect={() => lineLost(l, false)}><Undo /> Batalkan Lost Order</ContextMenu.Item>
							{:else}
								<ContextMenu.Item class="text-destructive" onSelect={() => lineLost(l, true)}><CircleX /> Lost Order</ContextMenu.Item>
							{/if}
						</ContextMenu.Content>
					</ContextMenu.Root>
				{:else}
					<tr><td colspan="9" class="px-3 py-6 text-center text-muted-foreground">{data.soId ? 'Belum ada item.' : 'Pilih sales order di atas.'}</td></tr>
				{/each}
			</tbody>
			{#if data.lines.length}
				<tfoot>
					<tr class="bg-muted/40 font-medium">
						<td class="px-3 py-2" colspan="2">Total</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('qty'))}</td>
						<td colspan="2"></td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('kotor'))}</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('pot'))}</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(detailTotal('netto'))}</td>
						<td></td>
					</tr>
				</tfoot>
			{/if}
		</table>
	</div>
{/snippet}

<PageHeader title="Monitoring Proses Sales Order" />

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Sales Bermasalah <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[15, 30, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari order, customer, salesman, gudang, keterangan..."
	>
		{#snippet row(item: SalesOrder)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow
							{...props}
							onclick={() => selectSo(item.id)}
							ondblclick={() => openReview(item)}
							data-state={data.soId === item.id ? 'selected' : undefined}
							class="cursor-default"
						>
							<TableCell class="whitespace-nowrap">
								<span class={['rounded px-1.5 py-0.5 text-xs font-medium', statusClass(item.statusProses)]}>
									{statusLabel(STATUS_PROSES_MONITORING, item.statusProses)}
								</span>
							</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.customerId}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={item.customerName}>{item.customerName}</TableCell>
							<TableCell class="whitespace-nowrap">{item.salesmanId}</TableCell>
							<TableCell>{item.namaSalesman}</TableCell>
							<TableCell>{item.currId}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.ppn)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.pot)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalQty)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalKotor)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalPotongan)}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.totalNetto)}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openReview(item)}><Eye /> Review</ContextMenu.Item>
					<ContextMenu.Item onSelect={() => ask({ action: 'reproses', so: item })}><Send /> Reproses Surat Jalan</ContextMenu.Item>
					<ContextMenu.Separator />
					<ContextMenu.Item class="text-destructive" onSelect={() => ask({ action: 'lostOrder', so: item })}><CircleX /> Lost Order</ContextMenu.Item>
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		SO yang tertahan di proses Surat Jalan (Stok N/A, Kredit Limit, Due Date, Gagal Proses). Klik baris untuk melihat Detail; klik kanan → Review / Reproses Surat
		Jalan / Lost Order, atau klik dua kali untuk Review.
	</p>
</div>

<section class="mt-6">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Detail
		{#if data.selected}<span class="font-normal text-muted-foreground normal-case">— {data.selected.orderId} · {data.selected.customerName} · {tgl(data.selected.tgl)}</span>{/if}
	</h2>
	{@render detailTable()}
	{#if data.lines.length}
		<p class="mt-2 text-xs text-muted-foreground">Klik kanan item → Lost Order (item tidak ikut dikirim) / Batalkan Lost Order.</p>
	{/if}
</section>

<Dialog.Root bind:open={reviewOpen}>
	<Dialog.Content class="max-h-[92vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>Review {data.selected?.orderId ?? ''}</Dialog.Title>
			<Dialog.Description>Sales order yang tertahan di proses Surat Jalan.</Dialog.Description>
		</Dialog.Header>
		{#if data.selected}
			{@const so = data.selected}
			<div class="grid min-w-0 gap-5">
				<div class="grid gap-5 md:grid-cols-2">
					<section class="grid content-start gap-3">
						<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Analisa</h3>
						{@render staticField('Nama Divisi', so.namaDivisi || so.divisiId)}
						<div class="grid gap-3 sm:grid-cols-[1fr_2fr]">
							{@render staticField('Salesman ID#', so.salesmanId)}
							{@render staticField('Nama Salesman', so.namaSalesman)}
						</div>
						<div class="grid gap-3 sm:grid-cols-[1fr_2fr]">
							{@render staticField('Customer ID#', so.customerId)}
							{@render staticField('Customer Name', so.customerName)}
						</div>
						<div class="grid gap-3 sm:grid-cols-2">
							{@render staticField('Prinsipal#', so.prinsipalId)}
							{@render staticField('Gudang ID#', so.namaGudang ? `${so.gudangId} — ${so.namaGudang}` : so.gudangId)}
						</div>
					</section>
					<section class="grid content-start gap-3">
						<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Order</h3>
						<div class="grid gap-3 sm:grid-cols-2">
							{@render staticField('Order ID#', so.orderId)}
							{@render staticField('Tanggal', tgl(so.tgl))}
							{@render staticField('Order Reff#', so.orderReff)}
							{@render staticField('Curr ID#', so.currId)}
							{@render staticField('% PPN', formatNumber(so.ppn), true)}
							{@render staticField('% Pot. Tambahan', formatNumber(so.pot), true)}
						</div>
						{@render staticField('Status Proses', statusLabel(STATUS_PROSES_MONITORING, so.statusProses))}
						{@render staticField('Keterangan', so.keterangan)}
					</section>
				</div>
				<section class="grid min-w-0 gap-3">
					<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Detail</h3>
					{@render detailTable()}
				</section>
			</div>
		{:else}
			<p class="py-6 text-center text-sm text-muted-foreground">Sales order tidak ditemukan atau sudah diproses.</p>
		{/if}
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (reviewOpen = false)}>Tutup</Button>
			{#if data.selected}
				{@const so = data.selected}
				<Button variant="outline" class="text-destructive" onclick={() => ask({ action: 'lostOrder', so })}><CircleX /> Lost Order</Button>
				<Button onclick={() => ask({ action: 'reproses', so })}><Send /> Reproses Surat Jalan</Button>
			{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<form
	bind:this={actionForm}
	method="POST"
	action={`?/${pending?.action ?? 'reproses'}`}
	class="hidden"
	use:enhance={() => {
		busy = true;
		const p = pending;
		return async ({ result }) => {
			busy = false;
			confirmOpen = false;
			if (result.type === 'success') {
				if (p) toast.success(doneText(p));
				// The order leaves the list after Reproses / Lost Order; a line change keeps it here.
				if (p?.action !== 'lineLost') {
					reviewOpen = false;
					if (data.soId === p?.so.id) return go({ so: null });
				}
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="soId" value={pending?.so.id ?? ''} />
	{#if pending?.action === 'lineLost'}
		<input type="hidden" name="lineId" value={pending.line.id} />
		<input type="hidden" name="lost" value={pending.lost ? '1' : '0'} />
	{/if}
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={confirmText.title}
	description={confirmText.description}
	confirmLabel={confirmText.label}
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => actionForm?.requestSubmit()}
/>
