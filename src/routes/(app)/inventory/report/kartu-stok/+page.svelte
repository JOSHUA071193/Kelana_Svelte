<script lang="ts">
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import ListFilter from '@lucide/svelte/icons/list-filter';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Printer from '@lucide/svelte/icons/printer';
	import Search from '@lucide/svelte/icons/search';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { KartuStokLookups } from '$lib/types/report-inventory';

	/**
	 * KARTU STOK BARANG (COT ReportINV3 → ReportINV3_KartuBrg0): Cabang, the picked product's
	 * opening stock in the picked warehouse and month, and the month's movements with a running
	 * Saldo. "Pilih Data" picks the product, month and warehouse (dialog_kartu_stok).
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

	const totalIn = $derived(data.rows.reduce((t, r) => t + r.qtyIn, 0));
	const totalOut = $derived(data.rows.reduce((t, r) => t + r.qtyOut, 0));
	const qtyAkhir = $derived(data.rows.length ? data.rows[data.rows.length - 1].saldo : (data.head?.qtyAwal ?? 0));

	/* --- Pilih Data (dialog_kartu_stok) ---------------------------------------------------------- */
	type Produk = KartuStokLookups['produk'][number];
	let lookups = $state<KartuStokLookups | null>(null);
	let loadingLookups = $state(false);
	let pilihOpen = $state(false);
	let produkOpen = $state(false);
	let saving = $state(false);
	let f = $state({ prinsipalId: '', produk: null as Produk | null, periode: '', gudangId: '' });

	const produkRows = $derived((lookups?.produk ?? []).filter((p) => !f.prinsipalId || p.prinsipalId === f.prinsipalId));
	const namaPrinsipal = (id: string) => lookups?.prinsipal.find((p) => p.prinsipalId === id)?.namaPrinsipal ?? '';
	const namaGudang = (id: string) => lookups?.gudang.find((g) => g.gudangId === id)?.namaGudang ?? '';

	async function openPilih() {
		if (!lookups) {
			loadingLookups = true;
			try {
				const res = await fetch('/inventory/report/kartu-stok/lookup');
				if (!res.ok) throw new Error(String(res.status));
				lookups = await res.json();
			} catch {
				toast.error('Gagal memuat data produk dan gudang.');
				return;
			} finally {
				loadingLookups = false;
			}
		}
		const produk = lookups!.produk.find((p) => p.idProduk === String(data.pilihan.idProduk)) ?? null;
		f = { prinsipalId: produk?.prinsipalId ?? '', produk, periode: data.pilihan.periode, gudangId: data.pilihan.gudangId };
		pilihOpen = true;
	}

	function pickPrinsipal(v: string) {
		f.prinsipalId = v;
		if (f.produk && v && f.produk.prinsipalId !== v) f.produk = null;
	}
	let preview = $state<string | null>(null);
</script>

<svelte:head>
	<title>Kartu Stok Barang — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Kartu Stok Barang">
	{#snippet actions()}
		<Button variant="outline" onclick={openPilih} disabled={loadingLookups}>
			{#if loadingLookups}<LoaderCircle class="animate-spin" />{:else}<ListFilter />{/if} Pilih Data
		</Button>
		<Button variant="outline" onclick={() => (preview = '/inventory/report/kartu-stok/cetak')} disabled={!data.head}><Printer /> Print Laporan</Button>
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
	<div class="border-b bg-muted/40 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Saldo Awal Barang</div>
	{#if data.head}
		<dl class="grid gap-x-6 gap-y-2 px-3 py-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
			<div><dt class="text-xs text-muted-foreground">Gudang</dt><dd class="font-medium">{data.head.gudangId} — {data.head.namaGudang}</dd></div>
			<div><dt class="text-xs text-muted-foreground">Periode</dt><dd class="font-medium">{bulan(data.pilihan.periode)}</dd></div>
			<div><dt class="text-xs text-muted-foreground">Prinsipal</dt><dd class="font-medium">{data.head.namaPrinsipal}</dd></div>
			<div><dt class="text-xs text-muted-foreground">Qty Awal</dt><dd class="font-semibold tabular-nums">{whole(data.head.qtyAwal)}</dd></div>
			<div class="sm:col-span-2 lg:col-span-4">
				<dt class="text-xs text-muted-foreground">Produk</dt>
				<dd class="font-medium">{data.head.produkId} — {data.head.namaProduk}</dd>
			</div>
		</dl>
	{:else}
		<p class="px-3 py-6 text-center text-sm text-muted-foreground">Belum ada produk dipilih. Klik <strong>Pilih Data</strong> untuk memilih produk, periode dan gudang.</p>
	{/if}
</section>

<section class="mt-4 overflow-hidden rounded-md border">
	<div class="border-b bg-muted/40 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
		Transaksi {#if data.head}<span class="font-normal normal-case">— {data.rows.length} transaksi</span>{/if}
	</div>
	<div class="overflow-x-auto">
		<table class="w-full text-sm">
			<thead>
				<tr class="border-b text-left text-xs text-muted-foreground">
					<th class="w-32 px-3 py-1.5 font-normal">Tgl Transaksi</th>
					<th class="w-48 px-3 py-1.5 font-normal">No. Bukti</th>
					<th class="px-3 py-1.5 font-normal">Keterangan</th>
					<th class="w-28 px-3 py-1.5 text-right font-normal">Qty IN</th>
					<th class="w-28 px-3 py-1.5 text-right font-normal">Qty OUT</th>
					<th class="w-28 px-3 py-1.5 text-right font-normal">Saldo</th>
				</tr>
			</thead>
			<tbody>
				{#each data.rows as r (r.id)}
					<tr class="border-b last:border-0 hover:bg-muted/50">
						<td class="px-3 py-1.5 whitespace-nowrap">{tgl(r.tgl)}</td>
						<td class="px-3 py-1.5 whitespace-nowrap">{r.orderId}</td>
						<td class="px-3 py-1.5">{r.keterangan}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{whole(r.qtyIn)}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{whole(r.qtyOut)}</td>
						<td class="px-3 py-1.5 text-right font-medium tabular-nums">{whole(r.saldo)}</td>
					</tr>
				{:else}
					<tr><td colspan="6" class="px-3 py-6 text-center text-muted-foreground">{data.head ? 'Tidak ada transaksi pada periode ini.' : '—'}</td></tr>
				{/each}
			</tbody>
			{#if data.head}
				<tfoot>
					<tr class="border-t bg-muted/40 font-medium">
						<td colspan="3" class="px-3 py-2">Total (Qty Akhir {whole(qtyAkhir)})</td>
						<td class="px-3 py-2 text-right tabular-nums">{whole(totalIn)}</td>
						<td class="px-3 py-2 text-right tabular-nums">{whole(totalOut)}</td>
						<td class="px-3 py-2 text-right tabular-nums">{whole(qtyAkhir)}</td>
					</tr>
				</tfoot>
			{/if}
		</table>
	</div>
</section>

<Dialog.Root bind:open={pilihOpen}>
	<Dialog.Content class="sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>Pilih Produk, Gudang, dan Periode</Dialog.Title>
			<Dialog.Description>Kartu stok produk ini di gudang dan bulan yang dipilih.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/pilih"
			class="grid gap-4"
			use:enhance={({ cancel }) => {
				if (!f.produk || !f.gudangId || !f.periode) {
					toast.error(!f.produk ? 'Produk wajib dipilih.' : !f.periode ? 'Periode wajib diisi.' : 'Gudang wajib dipilih.');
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
			<input type="hidden" name="idProduk" value={f.produk?.idProduk ?? ''} />
			<input type="hidden" name="gudangId" value={f.gudangId} />
			<div class="grid min-w-0 gap-1.5">
				<Label for="ks-prinsipal">Prinsipal</Label>
				<Select.Root type="single" value={f.prinsipalId} onValueChange={pickPrinsipal}>
					<Select.Trigger id="ks-prinsipal" class="w-full min-w-0">
						<span class="truncate">{f.prinsipalId ? `${f.prinsipalId} — ${namaPrinsipal(f.prinsipalId)}` : 'Semua prinsipal'}</span>
					</Select.Trigger>
					<Select.Content>
						<Select.Item value="" label="Semua prinsipal" />
						{#each lookups?.prinsipal ?? [] as p (p.prinsipalId)}<Select.Item value={p.prinsipalId} label={`${p.prinsipalId} — ${p.namaPrinsipal}`} />{/each}
					</Select.Content>
				</Select.Root>
			</div>
			<div class="grid min-w-0 gap-1.5">
				<Label>Produk *</Label>
				<Button type="button" variant="outline" class="w-full min-w-0 justify-between" onclick={() => (produkOpen = true)}>
					<span class="truncate">{f.produk ? `${f.produk.produkId} — ${f.produk.namaProduk}` : 'Pilih produk…'}</span>
					<Search class="opacity-60" />
				</Button>
			</div>
			<div class="grid gap-1.5">
				<Label for="ks-periode">Periode *</Label>
				<Input id="ks-periode" name="periode" type="month" bind:value={f.periode} required />
			</div>
			<div class="grid min-w-0 gap-1.5">
				<Label for="ks-gudang">Gudang *</Label>
				<Select.Root type="single" value={f.gudangId} onValueChange={(v) => (f.gudangId = v)}>
					<Select.Trigger id="ks-gudang" class="w-full min-w-0">
						<span class="truncate">{f.gudangId ? `${f.gudangId} — ${namaGudang(f.gudangId)}` : 'Pilih gudang…'}</span>
					</Select.Trigger>
					<Select.Content>
						{#each lookups?.gudang ?? [] as g (g.gudangId)}<Select.Item value={g.gudangId} label={`${g.gudangId} — ${g.namaGudang}`} />{/each}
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

<LookupPickerDialog
	bind:open={produkOpen}
	title="Produk"
	rows={produkRows}
	keyField="idProduk"
	selectedKey={f.produk?.idProduk ?? ''}
	allowClear={false}
	columns={[
		{ key: 'produkId', label: 'Kode Produk' },
		{ key: 'namaProduk', label: 'Nama Produk' },
		{ key: 'namaPrinsipal', label: 'Prinsipal' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.produk = r;
		f.prinsipalId = r.prinsipalId;
	}}
/>

<PrintPreviewDialog bind:src={preview} title="Kartu Stok Barang" />
