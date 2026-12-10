<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import DateField from '$lib/components/shared/date-field.svelte';
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Textarea } from '$lib/components/ui/textarea';
	import { toast } from '$lib/components/ui/sonner';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Eye from '@lucide/svelte/icons/eye';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Printer from '@lucide/svelte/icons/printer';
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import { SJ_TABS, type SjTab, type SuratJalan } from '$lib/types/surat-jalan';

	let { data } = $props();

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};

	const isSj = $derived(data.tab === 'sj');
	/** The salesman shows on Surat Jalan and Batal, the document kind on Batal and Sebagian — as the old grids did. */
	const showSalesman = $derived(data.tab === 'sj' || data.tab === 'batal');
	const showDokumen = $derived(data.tab === 'batal' || data.tab === 'sebagian');

	const BYPASS = [
		{ value: '1', label: 'Ya' },
		{ value: '0', label: 'Tidak' }
	];
	const DOKUMEN = [
		{ value: 'SJ', label: 'SJ' },
		{ value: 'RT', label: 'RT' }
	];

	/** tSJ1 grid1 (and its _TerimaFull / _Batal / _Sebagian variants). */
	const columns = $derived<DataTableColumn[]>([
		{ key: 'orderId', label: 'SJ ID#', sortable: true, filter: 'text', hideable: false },
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'orderReff', label: 'Order Reff#', sortable: true, filter: 'text' },
		{ key: 'customerName', label: 'Customer Name', sortable: true, filter: 'text' },
		...(showSalesman ? [{ key: 'namaSalesman', label: 'Nama Salesman', sortable: true, filter: 'text' as const, groupable: true }] : []),
		{ key: 'keterangan', label: 'Keterangan Koli', sortable: true, filter: 'text' },
		{ key: 'namaEkspedisi', label: 'Ekspedisi', sortable: true, filter: 'text', groupable: true },
		{ key: 'totalItem', label: 'Total Item', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'totalQty', label: 'Total Qty', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		...(showDokumen
			? [{ key: 'statusDokumen', label: 'Status Dokumen', sortable: true, filter: 'select' as const, filterOptions: DOKUMEN }]
			: []),
		{ key: 'statusByPass', label: 'ByPass ?', sortable: true, filter: 'select', filterOptions: BYPASS, format: (v) => (v ? 'Ya' : 'Tidak') }
	]);

	const loadExportRows = exportLoader<SuratJalan>('/inventory/surat-jalan/export', () => pageState.url.search);

	function go(params: Record<string, string | null>, reset: string[] = []) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		for (const k of reset) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}
	const switchTab = (tab: SjTab) => go({ tab, sj: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus', 'filters']);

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
	async function openDetail(item: SuratJalan) {
		if (data.sjId !== item.id) await go({ sj: item.id });
		detailOpen = true;
	}
	const closeDetail = (open: boolean) => {
		if (!open && data.sjId && !editOpen) go({ sj: null });
	};
	const lineQty = $derived(data.lines.reduce((a, l) => a + l.qty, 0));

	/* --- Edit Keterangan ---------------------------------------------------------------------- */
	let editOpen = $state(false);
	let f = $state({ id: '', orderId: '', ekspedisiId: '', keterangan: '', cp1: '', noHp: '', alamat: '' });
	function openEdit(item: SuratJalan) {
		f = { id: item.id, orderId: item.orderId, ekspedisiId: item.ekspedisiId, keterangan: item.keterangan, cp1: item.cp1, noHp: item.noHp, alamat: item.alamat };
		editOpen = true;
	}
	const ekspedisiLabel = $derived(data.ekspedisi.find((x) => x.id === f.ekspedisiId)?.nama ?? '');

	/* --- Cetak SJ ------------------------------------------------------------------------------ */
	let preview = $state<string | null>(null);
	const cetak = (item: SuratJalan) => (preview = `/inventory/surat-jalan/cetak/${item.id}`);
</script>

<svelte:head>
	<title>Surat Jalan — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Surat Jalan">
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

<div class="mt-4 flex flex-wrap border-b">
	{#each SJ_TABS as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id)}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Daftar Surat Jalan{isSj ? '' : ` — ${SJ_TABS.find((t) => t.id === data.tab)?.label}`}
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
		searchPlaceholder="Cari SJ, order reff, customer, salesman, ekspedisi..."
	>
		{#snippet row(item: SuratJalan)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => openDetail(item)} data-state={data.sjId === item.id ? 'selected' : undefined} class="cursor-default">
							<TableCell class="font-medium whitespace-nowrap">{item.orderId}</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.orderReff}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={item.customerName}>{item.customerName}</TableCell>
							{#if showSalesman}<TableCell>{item.namaSalesman}</TableCell>{/if}
							<TableCell class="max-w-[200px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
							<TableCell>{item.namaEkspedisi}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalItem)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalQty)}</TableCell>
							{#if showDokumen}<TableCell>{item.statusDokumen}</TableCell>{/if}
							<TableCell>{#if item.statusByPass}<Check class="size-4" />{/if}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openDetail(item)}><Eye /> Lihat Detail</ContextMenu.Item>
					{#if isSj}
						<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit Keterangan</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => cetak(item)}><Printer /> Cetak SJ</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isSj}
			Surat jalan bertanggal di rentang di atas (Get Data untuk mengganti). Klik kanan → Lihat Detail, Edit Keterangan atau Cetak SJ; klik dua kali untuk melihat item.
		{:else}
			Surat jalan yang statusnya diubah menjadi {SJ_TABS.find((t) => t.id === data.tab)?.label} pada rentang di atas. Qty retur (RT) dihitung negatif. Klik kanan → Lihat Detail, atau klik dua kali untuk melihat item.
		{/if}
	</p>
</div>

<Dialog.Root bind:open={detailOpen} onOpenChange={closeDetail}>
	<Dialog.Content class="max-h-[92vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-[min(1000px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>Surat Jalan {data.selected?.orderId ?? ''}</Dialog.Title>
			<Dialog.Description>
				{#if data.selected}
					{data.selected.customerName} · {tgl(data.selected.tgl)} · Order Reff {data.selected.orderReff}{data.selected.namaEkspedisi ? ` · ${data.selected.namaEkspedisi}` : ''}
				{/if}
			</Dialog.Description>
		</Dialog.Header>
		{#if data.selected}
			{@const sj = data.selected}
			<div class="grid gap-3 text-sm sm:grid-cols-3">
				<div class="rounded-md border px-3 py-2"><div class="text-xs text-muted-foreground">Kontak Personal</div>{sj.cp1 || '-'}</div>
				<div class="rounded-md border px-3 py-2"><div class="text-xs text-muted-foreground">No HP</div>{sj.noHp || '-'}</div>
				<div class="rounded-md border px-3 py-2"><div class="text-xs text-muted-foreground">Keterangan Koli</div>{sj.keterangan || '-'}</div>
				<div class="rounded-md border px-3 py-2 sm:col-span-3"><div class="text-xs text-muted-foreground">Alamat</div><span class="whitespace-pre-line">{sj.alamat || '-'}</span></div>
			</div>
			<div class="overflow-auto rounded-md border">
				<table class="w-full text-sm">
					<thead class="bg-background">
						<tr class="border-b text-left text-muted-foreground">
							<th class="px-3 py-2 font-medium">Stok#</th>
							<th class="px-3 py-2 font-medium">Nama Produk</th>
							<th class="px-3 py-2 font-medium">Nama Prinsipal</th>
							<th class="px-3 py-2 font-medium">Gudang</th>
							<th class="px-3 py-2 text-right font-medium">Qty</th>
						</tr>
					</thead>
					<tbody>
						{#each data.lines as l (l.id)}
							<tr class="border-b last:border-0">
								<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.stokId}</td>
								<td class="max-w-[380px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
								<td class="max-w-[220px] truncate px-3 py-1.5" title={l.namaPrinsipal}>{l.namaPrinsipal}</td>
								<td class="px-3 py-1.5 whitespace-nowrap">{l.namaGudang}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
							</tr>
						{:else}
							<tr><td colspan="5" class="px-3 py-6 text-center text-muted-foreground">Tidak ada item.</td></tr>
						{/each}
					</tbody>
					{#if data.lines.length}
						<tfoot>
							<tr class="bg-muted/40 font-medium">
								<td class="px-3 py-2" colspan="4">Total</td>
								<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineQty)}</td>
							</tr>
						</tfoot>
					{/if}
				</table>
			</div>
		{/if}
		<Dialog.Footer>
			{#if data.selected && data.selected.orderId.startsWith('SJ')}
				{@const sj = data.selected}
				<Button variant="outline" onclick={() => openEdit(sj)}><Pencil /> Edit Keterangan</Button>
				<Button variant="outline" onclick={() => cetak(sj)}><Printer /> Cetak SJ</Button>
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

<Dialog.Root bind:open={editOpen}>
	<Dialog.Content class="sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>Edit Keterangan</Dialog.Title>
			<Dialog.Description>Surat jalan {f.orderId}</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/edit"
			class="grid gap-4"
			use:enhance={() => {
				saving = true;
				return async ({ result, update }) => {
					saving = false;
					if (result.type === 'success') {
						editOpen = false;
						toast.success('Surat jalan disimpan.');
						await update({ reset: false });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={f.id} />
			<input type="hidden" name="ekspedisiId" value={f.ekspedisiId} />
			<div class="grid gap-1.5">
				<Label for="sj-eks">Ekspedisi *</Label>
				<Select.Root type="single" value={f.ekspedisiId} onValueChange={(v) => (f.ekspedisiId = v)}>
					<Select.Trigger id="sj-eks" class="w-full min-w-0">{ekspedisiLabel || 'Pilih ekspedisi'}</Select.Trigger>
					<Select.Content>
						{#each data.ekspedisi as x (x.id)}<Select.Item value={x.id} label={x.nama} />{/each}
					</Select.Content>
				</Select.Root>
			</div>
			<div class="grid gap-1.5">
				<Label for="sj-ket">Keterangan Koli</Label>
				<Input id="sj-ket" name="keterangan" maxlength={100} bind:value={f.keterangan} oninput={() => (f.keterangan = f.keterangan.toUpperCase())} />
			</div>
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="grid gap-1.5">
					<Label for="sj-cp">Kontak Personal *</Label>
					<Input id="sj-cp" name="cp1" maxlength={75} bind:value={f.cp1} required />
				</div>
				<div class="grid gap-1.5">
					<Label for="sj-hp">No HP *</Label>
					<Input id="sj-hp" name="noHp" maxlength={25} bind:value={f.noHp} required />
				</div>
			</div>
			<div class="grid gap-1.5">
				<Label for="sj-alamat">Alamat *</Label>
				<Textarea id="sj-alamat" name="alamat" rows={5} maxlength={250} bind:value={f.alamat} required />
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (editOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving || !f.ekspedisiId}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={rangeOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Get Data</Dialog.Title>
			<Dialog.Description>Tampilkan surat jalan pada rentang tanggal ini.</Dialog.Description>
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
						await go({ dari: r.dari, sampai: r.sampai, sj: null }, ['page', 'focus']);
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="grid gap-1.5">
					<Label for="sj-dari">Tanggal Awal *</Label>
					<DateField id="sj-dari" name="dari" bind:value={dari} required />
				</div>
				<div class="grid gap-1.5">
					<Label for="sj-sampai">Tanggal Akhir *</Label>
					<DateField id="sj-sampai" name="sampai" bind:value={sampai} required />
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

<PrintPreviewDialog bind:src={preview} title="Cetak Surat Jalan" />
