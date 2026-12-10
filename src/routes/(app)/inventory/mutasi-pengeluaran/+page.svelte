<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Send from '@lucide/svelte/icons/send';
	import Eye from '@lucide/svelte/icons/eye';
	import Truck from '@lucide/svelte/icons/truck';
	import Printer from '@lucide/svelte/icons/printer';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import MutasiFormDialog from '$lib/components/mutasi-pengeluaran/mutasi-form-dialog.svelte';
	import { jenisMutasiLabel, type Mutasi, type MutasiTab } from '$lib/types/mutasi-pengeluaran';

	let { data } = $props();

	const isDraft = $derived(data.tab === 'mutasi');
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	/** dd-MMM-yyyy, as the old grid showed it. */
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.slice(0, 10).split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};
	const tglJam = (v: string) => (v ? `${tgl(v)} ${v.slice(11, 16)}` : '');

	/** tMutasiOut1 grid1 / tMutasiOut1_History grid1 (History adds the numbers, courier and process time). */
	const columns = $derived<DataTableColumn[]>([
		...(isDraft
			? []
			: [
					{ key: 'orderId', label: 'Mutasi ID#', sortable: true, filter: 'text' as const, hideable: false },
					{ key: 'noTerima', label: 'Bukti Terima#', sortable: true, filter: 'text' as const }
				]),
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'jenisTransaksi', label: 'Jenis Transaksi', sortable: true, filter: 'text', groupable: true },
		{ key: 'orderReff', label: 'Mutasi Reff#', sortable: true, filter: 'text' },
		...(isDraft ? [{ key: 'namaDivisi', label: 'Nama Divisi', sortable: true, filter: 'text' as const, groupable: true }] : []),
		{ key: 'customerName', label: 'Nama Pelanggan', sortable: true, filter: 'text' },
		{ key: 'namaGudangAsal', label: 'Dari Gudang', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaGudangTujuan', label: 'Untuk Gudang', sortable: true, filter: 'text', groupable: true },
		...(isDraft ? [] : [{ key: 'namaEkspedisi', label: 'Ekspedisi', sortable: true, filter: 'text' as const, groupable: true }]),
		{ key: 'totalItem', label: 'Total Item', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'totalQty', label: 'Total Qty', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' },
		...(isDraft ? [] : [{ key: 'tglProses', label: 'Tgl Proses', sortable: true, type: 'date' as const }])
	]);
	const loadExportRows = exportLoader<Mutasi>('/inventory/mutasi-pengeluaran/export', () => pageState.url.search);

	function go(params: Record<string, string | null>, reset: string[] = []) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		for (const k of reset) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}
	const switchTab = (tab: MutasiTab) => go({ tab, mt: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	/* --- Form (drafts) ------------------------------------------------------------------------- */
	let formOpen = $state(false);
	let formMode = $state<'new' | 'edit'>('new');
	let idAtOpen = $state<string | null>(null);
	$effect(() => {
		if (formOpen && formMode === 'new' && data.mtId && data.mtId !== idAtOpen && data.selected) formMode = 'edit';
	});
	const formItem = $derived(formMode === 'edit' ? data.selected : null);
	function openNew() {
		formMode = 'new';
		idAtOpen = data.mtId;
		formOpen = true;
	}
	async function openEdit(item: Mutasi) {
		if (data.mtId !== item.id) await go({ mt: item.id });
		formMode = 'edit';
		formOpen = true;
	}

	/* --- View (History) ------------------------------------------------------------------------ */
	let viewOpen = $state(false);
	async function openView(item: Mutasi) {
		if (data.mtId !== item.id) await go({ mt: item.id });
		viewOpen = true;
	}
	const closeView = (open: boolean) => {
		if (!open && data.mtId) go({ mt: null });
	};

	/* --- Print --------------------------------------------------------------------------------- */
	let preview = $state<string | null>(null);
	let previewTitle = $state('');
	function cetak(item: Mutasi) {
		const pinjaman = item.jenisTransaksi === 'M-PJM';
		previewTitle = pinjaman ? 'Cetak SJ Pinjaman' : 'Cetak Mutasi';
		preview = `/inventory/mutasi-pengeluaran/${pinjaman ? 'cetak-sj-pinjaman' : 'cetak-mutasi'}/${item.id}`;
	}

	/* --- Ekspedisi (History, loans) ------------------------------------------------------------ */
	let eksOpen = $state(false);
	let eksTarget = $state<Mutasi | null>(null);
	let eksId = $state('');
	let eksSaving = $state(false);
	function openEkspedisi(item: Mutasi) {
		eksTarget = item;
		eksId = item.ekspedisiId;
		eksOpen = true;
	}
	const eksLabel = $derived(data.ekspedisi.find((x) => x.id === eksId)?.nama ?? '');

	/* --- Delete / Proses ----------------------------------------------------------------------- */
	let target = $state<Mutasi | null>(null);
	let pending = $state<'delete' | 'proses'>('proses');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: 'delete' | 'proses', item: Mutasi) {
		pending = action;
		target = item;
		confirmOpen = true;
	}
	const lineSum = $derived(data.lines.reduce((a, l) => a + l.qty, 0));
</script>

<svelte:head>
	<title>Mutasi Pengeluaran — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet staticField(label: string, value: string)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm" title={value}>{value || '-'}</div>
	</div>
{/snippet}

<PageHeader title="Mutasi Pengeluaran">
	{#snippet actions()}
		{#if isDraft}<Button onclick={openNew}><Plus /> Tambah Mutasi</Button>{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'mutasi', label: 'Pengeluaran Barang' }, { id: 'history', label: 'History' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as MutasiTab)}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		{isDraft ? 'Mutasi Keluar' : 'History Mutasi Keluar'} <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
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
		searchPlaceholder="Cari nomor, reff, pelanggan, gudang, keterangan..."
	>
		{#snippet row(item: Mutasi)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isDraft ? openEdit(item) : openView(item))} class="cursor-default">
							{#if !isDraft}
								<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>
								<TableCell class="whitespace-nowrap">{item.noTerima}</TableCell>
							{/if}
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{jenisMutasiLabel(item.jenisTransaksi)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							{#if isDraft}<TableCell>{item.namaDivisi}</TableCell>{/if}
							<TableCell class="max-w-[240px] truncate" title={item.customerName}>{item.customerName}</TableCell>
							<TableCell class="whitespace-nowrap">{item.namaGudangAsal}</TableCell>
							<TableCell class="whitespace-nowrap">{item.namaGudangTujuan}</TableCell>
							{#if !isDraft}<TableCell>{item.namaEkspedisi}</TableCell>{/if}
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalItem)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalQty)}</TableCell>
							<TableCell class="max-w-[240px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
							{#if !isDraft}<TableCell class="whitespace-nowrap">{tglJam(item.tglProses)}</TableCell>{/if}
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('proses', item)}><Send /> Proses Approved Dokumen</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('delete', item)}><Trash /> Delete</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openView(item)}><Eye /> Lihat Detail</ContextMenu.Item>
						{#if item.jenisTransaksi === 'M-PJM'}
							<ContextMenu.Item onSelect={() => openEkspedisi(item)}><Truck /> Ekspedisi</ContextMenu.Item>
							<ContextMenu.Item onSelect={() => cetak(item)}><Printer /> Print SJ Pinjaman</ContextMenu.Item>
						{:else}
							<ContextMenu.Item onSelect={() => cetak(item)}><Printer /> Print Mutasi</ContextMenu.Item>
						{/if}
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			Mutasi yang belum diproses. Klik kanan → Edit / Proses Approved Dokumen / Delete, atau klik dua kali untuk Edit.
		{:else}
			Mutasi yang sudah diproses. Klik kanan → Lihat Detail, Ekspedisi &amp; Print SJ Pinjaman (Mutasi Pinjaman), atau Print Mutasi (Mutasi Barang); klik dua kali untuk Lihat Detail.
		{/if}
	</p>
</div>

{#if isDraft}
	<MutasiFormDialog bind:open={formOpen} item={formItem} lines={formItem ? data.lines : []} lookups={data.lookups} />
{/if}

<Dialog.Root bind:open={viewOpen} onOpenChange={closeView}>
	<Dialog.Content class="max-h-[92vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-[min(1000px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>Mutasi {data.selected?.orderId ?? ''}</Dialog.Title>
			<Dialog.Description>
				{data.selected ? `${jenisMutasiLabel(data.selected.jenisTransaksi)} · ${tgl(data.selected.tgl)} · Bukti terima ${data.selected.noTerima}` : ''}
			</Dialog.Description>
		</Dialog.Header>
		{#if data.selected}
			{@const m = data.selected}
			<div class="grid min-w-0 gap-4">
				<div class="grid gap-3 sm:grid-cols-3">
					{@render staticField('Mutasi Reff#', m.orderReff)}
					{@render staticField('Dari Gudang', m.namaGudangAsal)}
					{@render staticField('Untuk Gudang', m.namaGudangTujuan)}
					{#if m.jenisTransaksi === 'M-PJM'}
						{@render staticField('Pelanggan', m.customerName)}
						{@render staticField('Kontak Person', m.cp1)}
						{@render staticField('No HP', m.noHp)}
						{@render staticField('Alamat', m.alamat)}
						{@render staticField('Ekspedisi', m.namaEkspedisi)}
					{/if}
					{@render staticField('Keterangan', m.keterangan)}
					{@render staticField('Tgl Proses', tglJam(m.tglProses))}
				</div>
				<div class="overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead>
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Stok ID#</th>
								<th class="px-3 py-2 font-medium">Nama Produk</th>
								<th class="px-3 py-2 font-medium">Sat Kecil</th>
								<th class="px-3 py-2 text-right font-medium">Total Qty</th>
							</tr>
						</thead>
						<tbody>
							{#each data.lines as l (l.id)}
								<tr class="border-b last:border-0">
									<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.produkId}</td>
									<td class="max-w-[420px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
									<td class="px-3 py-1.5">{l.satKecil}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
								</tr>
							{:else}
								<tr><td colspan="4" class="px-3 py-6 text-center text-muted-foreground">Tidak ada barang.</td></tr>
							{/each}
						</tbody>
						{#if data.lines.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="3">Total</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineSum)}</td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>
			</div>
		{/if}
		<Dialog.Footer>
			{#if data.selected}
				{@const m = data.selected}
				{#if m.jenisTransaksi === 'M-PJM'}
					<Button variant="outline" onclick={() => openEkspedisi(m)}><Truck /> Ekspedisi</Button>
				{/if}
				<Button variant="outline" onclick={() => cetak(m)}><Printer /> {m.jenisTransaksi === 'M-PJM' ? 'Print SJ Pinjaman' : 'Print Mutasi'}</Button>
			{/if}
			<Button
				variant="outline"
				onclick={() => {
					viewOpen = false;
					closeView(false);
				}}>Tutup</Button
			>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={eksOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Ekspedisi</Dialog.Title>
			<Dialog.Description>{eksTarget ? `${eksTarget.orderId} · ${eksTarget.customerName}` : ''}</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/ekspedisi"
			class="grid gap-4"
			use:enhance={() => {
				eksSaving = true;
				return async ({ result }) => {
					eksSaving = false;
					if (result.type === 'success') {
						toast.success('Ekspedisi disimpan.');
						eksOpen = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={eksTarget?.id ?? ''} />
			<input type="hidden" name="ekspedisiId" value={eksId} />
			<div class="grid min-w-0 gap-1.5">
				<Label for="mt-eks">Kode Ekspedisi *</Label>
				<Select.Root type="single" value={eksId} onValueChange={(v) => (eksId = v)}>
					<Select.Trigger id="mt-eks" class="w-full min-w-0">{eksLabel || 'Pilih ekspedisi'}</Select.Trigger>
					<Select.Content>
						{#each data.ekspedisi as x (x.id)}<Select.Item value={x.id} label={x.nama} />{:else}<div class="px-2 py-1.5 text-sm text-muted-foreground">
								Belum ada ekspedisi yang aktif.
							</div>{/each}
					</Select.Content>
				</Select.Root>
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (eksOpen = false)} disabled={eksSaving}>Batal</Button>
				<Button type="submit" disabled={eksSaving || !eksId}>
					{#if eksSaving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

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
				const d = result.data as { orderId?: string; noTerima?: string };
				toast.success(action === 'proses' ? `Proses Approved Dokumen ${d.orderId} Berhasil (bukti terima ${d.noTerima}).` : 'Mutasi dihapus.');
				if (data.mtId === target?.id) await go({ mt: null });
				else await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="id" value={target?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={pending === 'proses' ? 'Yakin mau diproses?' : 'Hapus mutasi?'}
	description={target
		? pending === 'proses'
			? `${target.orderReff}: ${target.namaGudangAsal} → ${target.namaGudangTujuan}, ${formatNumber(target.totalItem)} item. Mutasi diberi nomor TRK dan dibuatkan bukti terima TRM di gudang tujuan. Setelah ini tidak bisa diedit lagi.`
			: `${target.orderReff} (${tgl(target.tgl)}) beserta semua barangnya akan dihapus.`
		: ''}
	confirmLabel={pending === 'proses' ? 'Proses' : 'Hapus'}
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => actionForm?.requestSubmit()}
/>

<PrintPreviewDialog bind:src={preview} title={previewTitle} />
