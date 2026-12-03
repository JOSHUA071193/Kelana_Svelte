<script lang="ts">
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import ListFilter from '@lucide/svelte/icons/list-filter';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Printer from '@lucide/svelte/icons/printer';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import type { MutasiRow } from '$lib/types/report-inventory';

	/**
	 * MUTASI BARANG (COT ReportINV4 → ReportINV4_MutasiStok0): Cabang, the saved month and warehouse
	 * ("Pilih Data", ReportINV4_MutasiStok1) and every product's Qty Awal, Masuk, Keluar and Akhir
	 * there (ReportINV4_MutasiStok2). Print Laporan is rpt_inv_MutasiSaldo, for every prinsipal or one.
	 */
	let { data } = $props();

	const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
	const bulan = (ym: string) => {
		const [y, m] = ym.split('-');
		return `${MONTHS_LONG[Number(m) - 1]} ${y}`;
	};
	const whole = (v: unknown) => Number(v ?? 0).toLocaleString('id-ID', { maximumFractionDigits: 0 });

	/** ReportINV4_MutasiStok2 grid1, each quantity summed in the footer like its aggregate="Sum". */
	const qty = (key: string, label: string): DataTableColumn => ({ key, label, sortable: true, type: 'number', align: 'right', aggregate: 'sum', format: whole });
	const columns: DataTableColumn[] = [
		{ key: 'namaPrinsipal', label: 'Nama Prinsipal', sortable: true, filter: 'text', groupable: true },
		{ key: 'produkId', label: 'Kode Produk', sortable: true, filter: 'text', hideable: false },
		{ key: 'namaProduk', label: 'Nama Produk', sortable: true, filter: 'text' },
		qty('qtyAwal', 'Qty Awal'),
		qty('qtyMasuk', 'Qty Masuk'),
		qty('qtyKeluar', 'Qty Keluar'),
		qty('qtyAkhir', 'Qty Akhir')
	];

	const loadExportRows = $derived(exportLoader<MutasiRow>('/inventory/report/mutasi-barang/export', () => pageState.url.search));
	const ready = $derived(!!data.pilihan.gudangId);

	/* --- Pilih Data (ReportINV4_MutasiStok1 editForm1) ---------------------------------------- */
	let pilihOpen = $state(false);
	let saving = $state(false);
	let f = $state({ periode: '', gudangId: '' });
	const namaGudang = (id: string) => data.gudang.find((g) => g.gudangId === id)?.namaGudang ?? '';
	function openPilih() {
		f = { periode: data.pilihan.periode, gudangId: data.pilihan.gudangId };
		pilihOpen = true;
	}

	/* --- Print Laporan: rpt_inv_MutasiSaldo's prompts "Semua Prinsipal" / "Nama Prinsipal" ----- */
	let printOpen = $state(false);
	/** '' = Semua Prinsipal, else '=' + the name (a prinsipal may have an empty name). */
	let printPrinsipal = $state('');
	let preview = $state<string | null>(null);
	function openPrint() {
		printPrinsipal = '';
		printOpen = true;
	}
	function showPrint() {
		const q = printPrinsipal ? `?prinsipal=${encodeURIComponent(printPrinsipal.slice(1))}` : '';
		printOpen = false;
		preview = `/inventory/report/mutasi-barang/cetak${q}`;
	}
</script>

<svelte:head>
	<title>Mutasi Barang — KELANA ERP System</title>
</svelte:head>

<PageHeader title="Mutasi Stok Barang">
	{#snippet actions()}
		<Button variant="outline" onclick={openPilih}><ListFilter /> Pilih Data</Button>
		<Button variant="outline" onclick={openPrint} disabled={!ready}><Printer /> Print Laporan</Button>
		<Button variant="outline" onclick={() => invalidateAll()}><RefreshCw /> Refresh</Button>
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<section class="mt-4 overflow-hidden rounded-md border">
	<div class="border-b bg-muted/40 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Periode &amp; Gudang</div>
	{#if ready}
		<dl class="grid gap-x-6 gap-y-2 px-3 py-3 text-sm sm:grid-cols-3">
			<div><dt class="text-xs text-muted-foreground">Periode</dt><dd class="font-medium">{bulan(data.pilihan.periode)}</dd></div>
			<div><dt class="text-xs text-muted-foreground">Gudang#</dt><dd class="font-medium">{data.pilihan.gudangId}</dd></div>
			<div><dt class="text-xs text-muted-foreground">Nama Gudang</dt><dd class="font-medium">{data.namaGudang}</dd></div>
		</dl>
	{:else}
		<p class="px-3 py-6 text-center text-sm text-muted-foreground">Belum ada gudang dipilih. Klik <strong>Pilih Data</strong> untuk memilih periode dan gudang.</p>
	{/if}
</section>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Daftar Barang
		{#if ready}<span class="font-normal text-muted-foreground normal-case">— {formatNumber(data.result.total)} produk</span>{/if}
	</h2>
	<DataTable
		pageSizes={[20, 50, 100, 500]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		totals={data.result.totals}
		{loadExportRows}
		searchPlaceholder="Cari prinsipal, kode atau nama produk..."
	>
		{#snippet row(item: MutasiRow)}
			<TableRow>
				<TableCell class="max-w-[220px] truncate" title={item.namaPrinsipal}>{item.namaPrinsipal}</TableCell>
				<TableCell class="font-medium whitespace-nowrap">{item.produkId}</TableCell>
				<TableCell class="max-w-[360px] truncate" title={item.namaProduk}>{item.namaProduk}</TableCell>
				<TableCell class="text-right tabular-nums">{whole(item.qtyAwal)}</TableCell>
				<TableCell class="text-right tabular-nums">{whole(item.qtyMasuk)}</TableCell>
				<TableCell class="text-right tabular-nums">{whole(item.qtyKeluar)}</TableCell>
				<TableCell class="text-right font-medium tabular-nums">{whole(item.qtyAkhir)}</TableCell>
			</TableRow>
		{/snippet}
	</DataTable>
</div>

<p class="mt-2 text-xs text-muted-foreground">
	Seperti di COT, Qty Masuk dan Qty Keluar menghitung transaksi gudang ini sejak awal periode yang dipilih.
</p>

<Dialog.Root bind:open={pilihOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Pilih Periode &amp; Gudang</Dialog.Title>
			<Dialog.Description>Mutasi stok semua barang di gudang dan bulan yang dipilih.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/pilih"
			class="grid gap-4"
			use:enhance={({ cancel }) => {
				if (!f.periode || !f.gudangId) {
					toast.error(!f.periode ? 'Periode wajib diisi.' : 'Gudang wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						pilihOpen = false;
						await invalidateAll();
					} else {
						toast.error(result.type === 'failure' ? ((result.data?.error as string) ?? 'Terjadi kesalahan.') : 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="gudangId" value={f.gudangId} />
			<div class="grid gap-1.5">
				<Label for="mb-periode">Periode *</Label>
				<Input id="mb-periode" name="periode" type="month" bind:value={f.periode} required />
			</div>
			<div class="grid min-w-0 gap-1.5">
				<Label for="mb-gudang">Gudang *</Label>
				<Select.Root type="single" value={f.gudangId} onValueChange={(v) => (f.gudangId = v)}>
					<Select.Trigger id="mb-gudang" class="w-full min-w-0">
						<span class="truncate">{f.gudangId ? `${f.gudangId} — ${namaGudang(f.gudangId)}` : 'Pilih gudang…'}</span>
					</Select.Trigger>
					<Select.Content>
						{#each data.gudang as g (g.gudangId)}<Select.Item value={g.gudangId} label={`${g.gudangId} — ${g.namaGudang}`} />{/each}
					</Select.Content>
				</Select.Root>
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (pilihOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Tampilkan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={printOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Print Laporan Mutasi Stok</Dialog.Title>
			<Dialog.Description>Cetak semua prinsipal, atau satu prinsipal saja.</Dialog.Description>
		</Dialog.Header>
		<div class="grid min-w-0 gap-1.5">
			<Label for="mb-prinsipal">Prinsipal</Label>
			<Select.Root type="single" value={printPrinsipal} onValueChange={(v) => (printPrinsipal = v)}>
				<Select.Trigger id="mb-prinsipal" class="w-full min-w-0">
					<span class="truncate">{printPrinsipal ? printPrinsipal.slice(1) || '(tanpa prinsipal)' : 'Semua Prinsipal'}</span>
				</Select.Trigger>
				<Select.Content>
					<Select.Item value="" label="Semua Prinsipal" />
					{#each data.prinsipal as p (p)}<Select.Item value={`=${p}`} label={p || '(tanpa prinsipal)'} />{/each}
				</Select.Content>
			</Select.Root>
		</div>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (printOpen = false)}>Batal</Button>
			<Button onclick={showPrint}><Printer /> Preview</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<PrintPreviewDialog bind:src={preview} title="Mutasi Stok Barang" />
