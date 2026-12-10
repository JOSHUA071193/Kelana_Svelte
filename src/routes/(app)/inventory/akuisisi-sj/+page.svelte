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
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Eye from '@lucide/svelte/icons/eye';
	import Check from '@lucide/svelte/icons/check';
	import PackageCheck from '@lucide/svelte/icons/package-check';
	import PackageX from '@lucide/svelte/icons/package-x';
	import PackageMinus from '@lucide/svelte/icons/package-minus';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import type { AkuisisiAksi, AkuisisiLine, AkuisisiSj, ItemKembali } from '$lib/types/akuisisi-sj';

	let { data } = $props();

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};

	const BYPASS = [
		{ value: '1', label: 'Ya' },
		{ value: '0', label: 'Tidak' }
	];

	/** tSJAkuisisi1 grid1, plus how many items are already listed as coming back. */
	const columns: DataTableColumn[] = [
		{ key: 'orderId', label: 'SJ ID#', sortable: true, filter: 'text', hideable: false },
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'orderReff', label: 'Order Reff#', sortable: true, filter: 'text' },
		{ key: 'customerName', label: 'Customer Name', sortable: true, filter: 'text' },
		{ key: 'namaSalesman', label: 'Nama Salesman', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaEkspedisi', label: 'Ekspedisi', sortable: true, filter: 'text', groupable: true },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' },
		{ key: 'totalItem', label: 'Total Item', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'totalQty', label: 'Total Qty', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'itemKembali', label: 'Item Kembali', sortable: true, type: 'number', align: 'right' },
		{ key: 'statusByPass', label: 'ByPass ?', sortable: true, filter: 'select', filterOptions: BYPASS, format: (v) => (v ? 'Ya' : 'Tidak') }
	];

	const loadExportRows = exportLoader<AkuisisiSj>('/inventory/akuisisi-sj/export', () => pageState.url.search);

	function go(params: Record<string, string | null>) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		return goto(url, { keepFocus: true, noScroll: true });
	}

	/* --- Detail popup ------------------------------------------------------------------------- */
	let detailOpen = $state(false);
	async function openDetail(item: AkuisisiSj) {
		if (data.sjId !== item.id) await go({ sj: item.id });
		detailOpen = true;
	}
	const closeDetail = (open: boolean) => {
		if (!open && data.sjId && !returOpen && !confirmOpen) go({ sj: null });
	};
	const lineQty = $derived(data.lines.reduce((a, l) => a + l.qty, 0));
	const kembaliQty = $derived(data.kembali.reduce((a, l) => a + l.qty, 0));

	/* --- Terima Full / Batal Semua / Kembali Sebagian, and Delete Item ------------------------ */
	const AKSI: Record<AkuisisiAksi, { label: string; text: string }> = {
		terimaFull: { label: 'Terima Full', text: 'Semua barang diterima customer: faktur penjualan dibuat dan surat jalan ditutup.' },
		batalSemua: { label: 'Batal Semua', text: 'Semua barang kembali: surat jalan dibatalkan dan dibuatkan dokumen RT yang mengembalikan stok.' },
		kembaliSebagian: {
			label: 'Kembali Sebagian',
			text: 'Item Kembali dikembalikan ke stok (dokumen RT) dan sisanya dibuatkan faktur penjualan.'
		}
	};
	type Pending = { kind: 'proses'; aksi: AkuisisiAksi; sj: AkuisisiSj } | { kind: 'hapus'; item: ItemKembali };
	let pending = $state<Pending | null>(null);
	let confirmOpen = $state(false);
	let busy = $state(false);
	let prosesForm = $state<HTMLFormElement>();
	let hapusForm = $state<HTMLFormElement>();
	function ask(p: Pending) {
		pending = p;
		confirmOpen = true;
	}
	const confirmText = $derived.by(() => {
		if (!pending) return { title: '', desc: '', label: '' };
		if (pending.kind === 'hapus') return { title: 'Yakin mau dihapuskan ?', desc: `${pending.item.stokId} — ${pending.item.namaProduk} (Qty ${formatNumber(pending.item.qty)}) dihapus dari Item Kembali.`, label: 'Hapus' };
		const a = AKSI[pending.aksi];
		return { title: 'Yakin mau diproses ?', desc: `${a.label} — ${pending.sj.orderId}, ${pending.sj.customerName}.\n${a.text}`, label: a.label };
	});

	const afterAction = () => {
		busy = true;
		return async ({ result }: { result: { type: string; data?: Record<string, unknown> } }) => {
			busy = false;
			confirmOpen = false;
			returOpen = false;
			if (result.type === 'success') {
				toast.success(String(result.data?.message ?? 'Berhasil.'));
				if (pending?.kind === 'proses') {
					detailOpen = false;
					await go({ sj: null });
				} else await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error(String(result.data?.error ?? 'Terjadi kesalahan.'));
			}
		};
	};

	/* --- Retur Sebagian (dialog_sj_retur_sebagian) -------------------------------------------- */
	let returOpen = $state(false);
	let returLine = $state<AkuisisiLine | null>(null);
	let returQty = $state('');
	function openRetur(l: AkuisisiLine) {
		returLine = l;
		returQty = '';
		pending = null;
		returOpen = true;
	}
</script>

<svelte:head>
	<title>Akuisisi Surat Jalan — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Akuisisi Surat Jalan Kembali">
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

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Surat Jalan Kembali <span class="font-normal text-muted-foreground normal-case">— belum diproses ({formatNumber(data.result.total)})</span>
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
		searchPlaceholder="Cari SJ, order reff, customer, salesman, ekspedisi..."
	>
		{#snippet row(item: AkuisisiSj)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => openDetail(item)} data-state={data.sjId === item.id ? 'selected' : undefined} class="cursor-default">
							<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={item.customerName}>{item.customerName}</TableCell>
							<TableCell>{item.namaSalesman}</TableCell>
							<TableCell>{item.namaEkspedisi}</TableCell>
							<TableCell class="max-w-[200px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalItem)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalQty)}</TableCell>
							<TableCell class="text-right tabular-nums">{item.itemKembali ? formatNumber(item.itemKembali) : ''}</TableCell>
							<TableCell>{#if item.statusByPass}<Check class="size-4" />{/if}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openDetail(item)}><Eye /> Lihat Detail / Retur Sebagian</ContextMenu.Item>
					<ContextMenu.Separator />
					<ContextMenu.Item onSelect={() => ask({ kind: 'proses', aksi: 'terimaFull', sj: item })}><PackageCheck /> Terima Full</ContextMenu.Item>
					<ContextMenu.Item onSelect={() => ask({ kind: 'proses', aksi: 'batalSemua', sj: item })}><PackageX /> Batal Semua</ContextMenu.Item>
					<ContextMenu.Item onSelect={() => ask({ kind: 'proses', aksi: 'kembaliSebagian', sj: item })}><PackageMinus /> Kembali Sebagian</ContextMenu.Item>
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		Surat jalan yang belum diproses. Klik kanan untuk Terima Full, Batal Semua atau Kembali Sebagian. Untuk kembali sebagian, buka detail (klik dua kali), isi Retur Sebagian
		per item, lalu proses Kembali Sebagian.
	</p>
</div>

<Dialog.Root bind:open={detailOpen} onOpenChange={closeDetail}>
	<Dialog.Content class="max-h-[92vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-[min(1100px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>Surat Jalan {data.selected?.orderId ?? ''}</Dialog.Title>
			<Dialog.Description>
				{#if data.selected}
					{data.selected.customerName} · {tgl(data.selected.tgl)} · Order Reff {data.selected.orderReff}{data.selected.namaEkspedisi ? ` · ${data.selected.namaEkspedisi}` : ''}
				{/if}
			</Dialog.Description>
		</Dialog.Header>
		{#if data.selected}
			<div class="grid min-w-0 gap-2">
				<h3 class="text-sm font-semibold uppercase">Detail</h3>
				<div class="overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead class="bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Stok#</th>
								<th class="px-3 py-2 font-medium">Nama Produk</th>
								<th class="px-3 py-2 font-medium">Nama Prinsipal</th>
								<th class="px-3 py-2 font-medium">Keluar Dari Gudang</th>
								<th class="px-3 py-2 text-right font-medium">Qty</th>
								<th class="px-3 py-2 text-right font-medium">Kembali</th>
								<th class="px-3 py-2"></th>
							</tr>
						</thead>
						<tbody>
							{#each data.lines as l (l.id)}
								<tr class="border-b last:border-0">
									<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.stokId}</td>
									<td class="max-w-[340px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
									<td class="max-w-[200px] truncate px-3 py-1.5" title={l.namaPrinsipal}>{l.namaPrinsipal}</td>
									<td class="px-3 py-1.5 whitespace-nowrap">{l.namaGudang}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{l.qtyKembali ? formatNumber(l.qtyKembali) : ''}</td>
									<td class="px-3 py-1 text-right">
										<Button size="sm" variant="outline" disabled={l.qtyKembali > 0} onclick={() => openRetur(l)}><Undo2 /> Retur Sebagian</Button>
									</td>
								</tr>
							{:else}
								<tr><td colspan="7" class="px-3 py-6 text-center text-muted-foreground">Tidak ada item.</td></tr>
							{/each}
						</tbody>
						{#if data.lines.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="4">Total</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineQty)}</td>
									<td class="px-3 py-2 text-right tabular-nums">{kembaliQty ? formatNumber(kembaliQty) : ''}</td>
									<td></td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>

				<h3 class="mt-2 text-sm font-semibold uppercase">Item Kembali</h3>
				<div class="overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead class="bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Stok#</th>
								<th class="px-3 py-2 font-medium">Nama Produk</th>
								<th class="px-3 py-2 font-medium">Nama Prinsipal</th>
								<th class="px-3 py-2 font-medium">Gudang</th>
								<th class="px-3 py-2 text-right font-medium">Qty</th>
								<th class="px-3 py-2"></th>
							</tr>
						</thead>
						<tbody>
							{#each data.kembali as k (k.id)}
								<tr class="border-b last:border-0">
									<td class="px-3 py-1.5 font-medium whitespace-nowrap">{k.stokId}</td>
									<td class="max-w-[340px] truncate px-3 py-1.5" title={k.namaProduk}>{k.namaProduk}</td>
									<td class="max-w-[200px] truncate px-3 py-1.5" title={k.namaPrinsipal}>{k.namaPrinsipal}</td>
									<td class="px-3 py-1.5 whitespace-nowrap">{k.namaGudang}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(k.qty)}</td>
									<td class="px-3 py-1 text-right">
										<Button size="sm" variant="ghost" onclick={() => ask({ kind: 'hapus', item: k })} aria-label="Hapus item kembali"><Trash2 /></Button>
									</td>
								</tr>
							{:else}
								<tr><td colspan="6" class="px-3 py-4 text-center text-muted-foreground">Belum ada. Pakai Retur Sebagian pada item di atas.</td></tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>
		{/if}
		<Dialog.Footer class="flex-wrap gap-2">
			{#if data.selected}
				{@const sj = data.selected}
				<Button variant="outline" onclick={() => ask({ kind: 'proses', aksi: 'terimaFull', sj })} disabled={data.kembali.length > 0}><PackageCheck /> Terima Full</Button>
				<Button variant="outline" onclick={() => ask({ kind: 'proses', aksi: 'batalSemua', sj })} disabled={data.kembali.length > 0}><PackageX /> Batal Semua</Button>
				<Button variant="outline" onclick={() => ask({ kind: 'proses', aksi: 'kembaliSebagian', sj })} disabled={data.kembali.length === 0}><PackageMinus /> Kembali Sebagian</Button>
			{/if}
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

<Dialog.Root bind:open={returOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Retur Sebagian</Dialog.Title>
			<Dialog.Description>{returLine ? `${returLine.stokId} — ${returLine.namaProduk} (dikirim ${formatNumber(returLine.qty)})` : ''}</Dialog.Description>
		</Dialog.Header>
		<form method="POST" action="?/returSebagian" class="grid gap-4" use:enhance={afterAction}>
			<input type="hidden" name="sjId2" value={returLine?.id ?? ''} />
			<div class="grid gap-1.5">
				<Label for="ak-qty">Qty Retur *</Label>
				<Input id="ak-qty" name="qty" type="number" min="1" max={returLine?.qty ?? undefined} step="1" bind:value={returQty} required />
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (returOpen = false)} disabled={busy}>Batal</Button>
				<Button type="submit" disabled={busy}>
					{#if busy}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<form method="POST" action="?/proses" class="hidden" bind:this={prosesForm} use:enhance={afterAction}>
	<input type="hidden" name="sjId" value={pending?.kind === 'proses' ? pending.sj.id : ''} />
	<input type="hidden" name="aksi" value={pending?.kind === 'proses' ? pending.aksi : ''} />
</form>
<form method="POST" action="?/hapusKembali" class="hidden" bind:this={hapusForm} use:enhance={afterAction}>
	<input type="hidden" name="sjId2" value={pending?.kind === 'hapus' ? pending.item.id : ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={confirmText.title}
	description={confirmText.desc}
	confirmLabel={confirmText.label}
	cancelLabel="Batal"
	confirmVariant={pending?.kind === 'hapus' || (pending?.kind === 'proses' && pending.aksi === 'batalSemua') ? 'destructive' : 'default'}
	loading={busy}
	onConfirm={() => (pending?.kind === 'hapus' ? hapusForm : prosesForm)?.requestSubmit()}
/>
