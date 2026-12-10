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
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Send from '@lucide/svelte/icons/send';
	import Eye from '@lucide/svelte/icons/eye';
	import Settings from '@lucide/svelte/icons/settings';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import ClipboardPen from '@lucide/svelte/icons/clipboard-pen';
	import ListX from '@lucide/svelte/icons/list-x';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Save from '@lucide/svelte/icons/save';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import SoFormDialog from './so-form-dialog.svelte';
	import { SO_STAGE, type SoLine, type SoLookups, type SoStage, type SoTab, type SoTotals, type StokOpname } from '$lib/types/stok-opname';
	import type { PaginatedResult } from '$lib/types';
	import type { MemberInfo } from '$lib/types/member';

	/**
	 * Stok Opname (Inventory241 / 242 / 243, tOpname10 / 20 / 30): the stage's documents with their
	 * old actions, and History. Lines open in a popup; on Entry Fisik the counted stock is typed
	 * there (tOpname22's inline edit).
	 */
	let {
		data
	}: {
		data: {
			stage: SoStage;
			memberId: number;
			member: MemberInfo | null;
			tab: SoTab;
			lookups: SoLookups;
			result: PaginatedResult<StokOpname> & { totals: SoTotals };
			soId: string | null;
			selected: StokOpname | null;
			lines: SoLine[];
		};
	} = $props();

	type Action = 'delete' | 'clearLines' | 'generateForm' | 'approveForm' | 'approveFisik' | 'stokAkhir' | 'approveAdjustment';

	const meta = $derived(SO_STAGE[data.stage]);
	const isDraft = $derived(data.tab === 'draft');
	const stage = $derived(data.stage);
	/** Entry Fisik shows only the counted stock; the other pages the system stock and difference too. */
	const allQty = $derived(stage !== 'entry');
	const editingFisik = $derived(stage === 'entry' && isDraft);

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	/** dd-MMM-yyyy, as the old grid showed it. */
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.slice(0, 10).split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};

	/** grid1 of tOpname11 / 21 / 31 (and _History), plus the lines' totals. */
	const columns = $derived<DataTableColumn[]>([
		...(stage === 'generate' && isDraft ? [] : [{ key: 'orderId', label: 'Bukti Opname#', sortable: true, filter: 'text' as const, hideable: false }]),
		{ key: 'tgl', label: 'Tanggal Opname', sortable: true, type: 'date' },
		{ key: 'prinsipalId', label: 'Prinsipal ID#', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaPrinsipal', label: 'Nama Prinsipal', sortable: true, filter: 'text' },
		{ key: 'gudangId', label: 'Untuk Gudang#', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaGudang', label: 'Nama Gudang', sortable: true, filter: 'text' },
		{ key: 'orderReff', label: 'Reff. Opname#', sortable: true, filter: 'text' },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' },
		{ key: 'totalItem', label: 'Total Item', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		...(stage === 'generate' ? [] : [{ key: 'totalFisik', label: 'Total Fisik', sortable: true, type: 'number' as const, align: 'right' as const, aggregate: 'sum' as const }]),
		...(stage === 'proses'
			? [
					{ key: 'totalOpname', label: 'Total Stok Opname', sortable: true, type: 'number' as const, align: 'right' as const, aggregate: 'sum' as const },
					{ key: 'totalSelisih', label: 'Total Selisih', sortable: true, type: 'number' as const, align: 'right' as const, aggregate: 'sum' as const }
				]
			: [])
	]);
	const loadExportRows = $derived(exportLoader<StokOpname>(`${meta.path}/export`, () => pageState.url.search));

	function go(params: Record<string, string | null>, reset: string[] = []) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		for (const k of reset) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}
	const switchTab = (tab: SoTab) => go({ tab, so: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	/* --- Form (Generate drafts) ---------------------------------------------------------------- */
	let formOpen = $state(false);
	let formItem = $state<StokOpname | null>(null);
	function openNew() {
		formItem = null;
		formOpen = true;
	}
	function openEdit(item: StokOpname) {
		formItem = item;
		formOpen = true;
	}

	/* --- Detail popup ---------------------------------------------------------------------------- */
	let detailOpen = $state(false);
	let lineSearch = $state('');
	/** Entry Fisik: the typed counts by line id, as text, until saved. */
	let edits = $state<Record<string, string>>({});
	let savingFisik = $state(false);
	async function openDetail(item: StokOpname) {
		lineSearch = '';
		edits = {};
		if (data.soId !== item.id) await go({ so: item.id });
		detailOpen = true;
	}
	/** Closing drops unsaved counts only after asking; the dialog itself (Esc / outside) comes here too. */
	function closeDetail(open: boolean) {
		if (open) return;
		if (dirty.length && !confirm('Perubahan Qty Stok Fisik belum disimpan. Tutup tanpa menyimpan?')) {
			detailOpen = true;
			return;
		}
		detailOpen = false;
		edits = {};
		if (data.soId) go({ so: null });
	}
	const shownLines = $derived.by(() => {
		const q = lineSearch.trim().toLowerCase();
		return q ? data.lines.filter((l) => l.produkId.toLowerCase().includes(q) || l.namaProduk.toLowerCase().includes(q)) : data.lines;
	});
	const qtyOf = (l: SoLine) => (l.id in edits ? Number(edits[l.id] || 0) : l.qtyFisik);
	const dirty = $derived(data.lines.filter((l) => l.id in edits && edits[l.id] !== '' && Number(edits[l.id]) !== l.qtyFisik));
	const invalid = $derived(Object.values(edits).some((v) => v !== '' && !(Number(v) >= 0 && Math.round(Number(v) * 100) === Number(v) * 100)));
	const sums = $derived({
		opname: data.lines.reduce((a, l) => a + l.qtyOpname, 0),
		fisik: data.lines.reduce((a, l) => a + qtyOf(l), 0),
		selisih: data.lines.reduce((a, l) => a + l.qtySelisih, 0)
	});

	/* --- Actions --------------------------------------------------------------------------------- */
	let target = $state<StokOpname | null>(null);
	let pending = $state<Action>('approveForm');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	/** The old confirmations; actions without one ran at once. */
	const CONFIRM: Partial<Record<Action, { title: string; label: string }>> = {
		delete: { title: 'Hapus form stok opname?', label: 'Hapus' },
		clearLines: { title: 'Yakin semua detail ini mau dihapuskan ?', label: 'Hapus Semua' },
		approveForm: { title: 'Yakin dokumen mau diproses ?', label: 'Proses' },
		approveFisik: { title: 'Yakin dokumen ini mau diproses ?', label: 'Proses' },
		approveAdjustment: { title: 'Yakin dokumen ini mau diproses ?', label: 'Proses' }
	};
	const DESCRIBE: Record<Action, (t: StokOpname) => string> = {
		delete: (t) => `${t.orderReff} (${tgl(t.tgl)}) beserta ${formatNumber(t.totalItem)} barangnya akan dihapus.`,
		clearLines: (t) => `${formatNumber(t.totalItem)} barang di ${t.orderReff} dihapus. Form bisa digenerate ulang.`,
		generateForm: () => '',
		approveForm: (t) => `${t.orderReff}: ${t.namaPrinsipal}, ${t.namaGudang}, ${formatNumber(t.totalItem)} item. Dokumen diberi nomor SOP dan pindah ke Entry Fisik.`,
		approveFisik: (t) =>
			`${t.orderId}: stok sistem per ${tgl(t.tgl)} dihitung, selisih dengan stok fisik dicatat, lalu dokumen pindah ke Proses Stok Opname & Adjustment.`,
		stokAkhir: () => '',
		approveAdjustment: (t) =>
			`${t.orderId}: selisih stok dibukukan sebagai Koreksi Stok (−) / (+) di ${t.namaGudang}. Dokumen tidak bisa diubah lagi.`
	};
	const OK: Partial<Record<Action, string>> = { delete: 'Form stok opname dihapus.', clearLines: 'Semua detail dihapus.' };

	function ask(action: Action, item: StokOpname) {
		pending = action;
		target = item;
		if (CONFIRM[action]) confirmOpen = true;
		else queueMicrotask(() => actionForm?.requestSubmit());
	}
</script>

<svelte:head>
	<title>{meta.title} — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet num(v: number, cls = '')}
	<td class={['px-3 py-1.5 text-right tabular-nums', cls]}>{formatNumber(v)}</td>
{/snippet}

<PageHeader title={meta.title}>
	{#snippet actions()}
		{#if stage === 'generate' && isDraft}<Button onclick={openNew}><Plus /> Tambah Form</Button>{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'draft', label: meta.draftTab }, { id: 'history', label: 'History' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as SoTab)}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		{isDraft ? meta.draftTab : `History ${meta.draftTab}`} <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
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
		searchPlaceholder="Cari nomor, reff, prinsipal, gudang, keterangan..."
	>
		{#snippet row(item: StokOpname)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (stage === 'generate' && isDraft ? openEdit(item) : openDetail(item))} class="cursor-default">
							{#if !(stage === 'generate' && isDraft)}<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>{/if}
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.prinsipalId}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.namaPrinsipal}>{item.namaPrinsipal}</TableCell>
							<TableCell class="whitespace-nowrap">{item.gudangId}</TableCell>
							<TableCell class="max-w-[220px] truncate" title={item.namaGudang}>{item.namaGudang}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalItem)}</TableCell>
							{#if stage !== 'generate'}<TableCell class="text-right tabular-nums">{formatNumber(item.totalFisik)}</TableCell>{/if}
							{#if stage === 'proses'}
								<TableCell class="text-right tabular-nums">{formatNumber(item.totalOpname)}</TableCell>
								<TableCell class="text-right tabular-nums">{formatNumber(item.totalSelisih)}</TableCell>
							{/if}
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if editingFisik}
						<ContextMenu.Item onSelect={() => openDetail(item)}><ClipboardPen /> Entry Stok Fisik</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openDetail(item)}><Eye /> Lihat Detail</ContextMenu.Item>
					{/if}
					{#if isDraft && stage === 'generate'}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item onSelect={() => ask('generateForm', item)}><Settings /> Generate Form Stok Opname</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('approveForm', item)}><Send /> Proses Approved Dokumen</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item disabled={item.totalItem === 0} onSelect={() => ask('clearLines', item)}><ListX /> Delete All Data Detail</ContextMenu.Item>
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('delete', item)}><Trash /> Delete</ContextMenu.Item>
					{:else if isDraft && stage === 'entry'}
						<ContextMenu.Item onSelect={() => ask('approveFisik', item)}><Send /> Approved Dokumen Fisik</ContextMenu.Item>
					{:else if isDraft && stage === 'proses'}
						<ContextMenu.Item onSelect={() => ask('stokAkhir', item)}><CalendarClock /> Generate Saldo Akhir</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('approveAdjustment', item)}><Send /> Approved Proses Adjustment Stok</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if !isDraft}
			Dokumen yang sudah diproses di tahap ini. Klik kanan → Lihat Detail, atau klik dua kali.
		{:else if stage === 'generate'}
			Klik kanan → Generate Form Stok Opname untuk mengisi daftar barang prinsipal, lalu Proses Approved Dokumen. Klik dua kali untuk Edit.
		{:else if stage === 'entry'}
			Klik kanan → Entry Stok Fisik untuk mengisi hasil hitung fisik (atau klik dua kali), lalu Approved Dokumen Fisik.
		{:else}
			Klik kanan → Generate Saldo Akhir untuk menghitung ulang stok sistem, lalu Approved Proses Adjustment Stok untuk membukukan selisihnya. Klik dua kali untuk Lihat Detail.
		{/if}
	</p>
</div>

{#if stage === 'generate' && isDraft}
	<SoFormDialog bind:open={formOpen} item={formItem} lookups={data.lookups} />
{/if}

<Dialog.Root bind:open={detailOpen} onOpenChange={closeDetail}>
	<Dialog.Content class="max-h-[94vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,96vw)]">
		<Dialog.Header>
			<Dialog.Title>{data.selected?.orderId && data.selected.orderId !== '-' ? data.selected.orderId : (data.selected?.orderReff ?? '')} — Daftar Barang</Dialog.Title>
			<Dialog.Description>
				{data.selected ? `${tgl(data.selected.tgl)} · ${data.selected.namaPrinsipal} · ${data.selected.namaGudang} · ${formatNumber(data.lines.length)} item` : ''}
			</Dialog.Description>
		</Dialog.Header>
		<div class="flex flex-wrap items-center gap-2">
			<Label for="so-line-search" class="sr-only">Cari barang</Label>
			<Input id="so-line-search" class="max-w-xs" placeholder="Cari kode / nama barang..." bind:value={lineSearch} />
			{#if editingFisik}
				<span class="text-xs text-muted-foreground">Isi Qty Stok Fisik (satuan kecil), lalu Simpan.</span>
			{/if}
		</div>
		<div class="max-h-[60vh] overflow-auto rounded-md border">
			<table class="w-full text-sm">
				<thead class="sticky top-0 z-10 bg-background">
					<tr class="border-b text-left text-muted-foreground">
						<th class="px-3 py-2 font-medium">Stok ID#</th>
						<th class="px-3 py-2 font-medium">Nama Produk</th>
						<th class="px-3 py-2 font-medium">Sat Besar</th>
						<th class="px-3 py-2 font-medium">Sat Kecil</th>
						<th class="px-3 py-2 text-right font-medium">Isi Besar</th>
						<th class="px-3 py-2 text-right font-medium">Hrg Besar</th>
						<th class="px-3 py-2 text-right font-medium">Hrg Kecil</th>
						{#if allQty}<th class="px-3 py-2 text-right font-medium">Qty Stok Opname</th>{/if}
						<th class="px-3 py-2 text-right font-medium">Qty Stok Fisik</th>
						{#if allQty}<th class="px-3 py-2 text-right font-medium">Qty Selisih</th>{/if}
					</tr>
				</thead>
				<tbody>
					{#each shownLines as l (l.id)}
						<tr class="border-b last:border-0 hover:bg-muted/40">
							<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.produkId}</td>
							<td class="max-w-[360px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
							<td class="px-3 py-1.5">{l.satBesar}</td>
							<td class="px-3 py-1.5">{l.satKecil}</td>
							{@render num(l.isiBesar)}
							{@render num(l.hrgBesar)}
							{@render num(l.hrgKecil)}
							{#if allQty}{@render num(l.qtyOpname)}{/if}
							{#if editingFisik}
								<td class="px-2 py-1 text-right">
									<Input
										type="number"
										min="0"
										step="0.01"
										inputmode="decimal"
										class={['ml-auto h-8 w-28 text-right tabular-nums', l.id in edits && Number(edits[l.id]) !== l.qtyFisik && 'border-primary']}
										value={l.id in edits ? edits[l.id] : String(l.qtyFisik)}
										oninput={(e) => (edits[l.id] = (e.currentTarget as HTMLInputElement).value)}
										aria-label={`Qty Stok Fisik ${l.produkId}`}
									/>
								</td>
							{:else}
								{@render num(l.qtyFisik)}
							{/if}
							{#if allQty}{@render num(l.qtySelisih, l.qtySelisih < 0 ? 'text-destructive' : '')}{/if}
						</tr>
					{:else}
						<tr>
							<td colspan="10" class="px-3 py-6 text-center text-muted-foreground">
								{data.lines.length ? 'Tidak ada barang yang cocok.' : stage === 'generate' ? 'Belum ada barang. Klik kanan → Generate Form Stok Opname.' : 'Tidak ada barang.'}
							</td>
						</tr>
					{/each}
				</tbody>
				{#if data.lines.length}
					<tfoot class="sticky bottom-0 bg-muted">
						<tr class="font-medium">
							<td class="px-3 py-2" colspan="7">Total ({formatNumber(data.lines.length)} item)</td>
							{#if allQty}{@render num(sums.opname)}{/if}
							{@render num(sums.fisik)}
							{#if allQty}{@render num(sums.selisih)}{/if}
						</tr>
					</tfoot>
				{/if}
			</table>
		</div>
		<Dialog.Footer>
			{#if editingFisik && data.selected}
				<form
					method="POST"
					action="?/fisik"
					class="contents"
					use:enhance={({ cancel }) => {
						if (invalid) {
							toast.error('Qty Stok Fisik harus angka 0 atau lebih, maksimal 2 desimal.');
							cancel();
							return;
						}
						savingFisik = true;
						return async ({ result }) => {
							savingFisik = false;
							if (result.type === 'success') {
								toast.success(`Qty Stok Fisik disimpan (${formatNumber((result.data as { changed?: number })?.changed ?? 0)} barang).`);
								edits = {};
								await invalidateAll();
							} else if (result.type === 'failure') {
								toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
							}
						};
					}}
				>
					<input type="hidden" name="id" value={data.selected.id} />
					<input type="hidden" name="entries" value={JSON.stringify(dirty.map((l) => ({ lineId: l.id, qty: Number(edits[l.id]) })))} />
					<Button type="submit" disabled={savingFisik || dirty.length === 0}>
						{#if savingFisik}<LoaderCircle class="animate-spin" />{:else}<Save />{/if}
						Simpan{dirty.length ? ` (${dirty.length})` : ''}
					</Button>
				</form>
			{/if}
			<Button variant="outline" onclick={() => closeDetail(false)}>Tutup</Button>
		</Dialog.Footer>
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
		const t = toast.loading('Memproses…');
		return async ({ result }) => {
			busy = false;
			confirmOpen = false;
			toast.dismiss(t);
			if (result.type === 'success') {
				toast.success(OK[action] ?? ((result.data as { pesan?: string })?.pesan || 'Berhasil.'));
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			} else {
				toast.error('Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="id" value={target?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={CONFIRM[pending]?.title ?? ''}
	description={target ? DESCRIBE[pending](target) : ''}
	confirmLabel={CONFIRM[pending]?.label ?? 'Proses'}
	cancelLabel="Batal"
	loading={busy}
	confirmVariant={pending === 'delete' || pending === 'clearLines' ? 'destructive' : 'default'}
	onConfirm={() => actionForm?.requestSubmit()}
/>
