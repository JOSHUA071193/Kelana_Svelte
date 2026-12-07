<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import DateField from '$lib/components/shared/date-field.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import ListFilter from '@lucide/svelte/icons/list-filter';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Printer from '@lucide/svelte/icons/printer';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import { GL_REPORT, GL_REPORT_SLUG, type GlPilihan, type GlReport, type GlReportRow } from '$lib/types/report-gl';
	import type { MemberInfo } from '$lib/types/member';
	import type { PaginatedResult } from '$lib/types';

	/**
	 * Report › GL (COT ReportGL1-3): the saved choice ("Pilih Data", the old Retrieve dialog), the
	 * report's grid and Print Laporan (the old Refresh → ReportViewer).
	 */
	let {
		data
	}: {
		data: {
			report: GlReport;
			memberId: number;
			member: MemberInfo | null;
			pilihan: GlPilihan;
			ready: boolean;
			saldoAwal: number;
			result: PaginatedResult<GlReportRow> & { totals: Record<string, number> };
		};
	} = $props();

	type Perkiraan = { accountNo: string; accountName: string; tipeAccount: string; currId: string };

	const def = $derived(GL_REPORT[data.report]);
	const base = $derived(`/gl/report/${GL_REPORT_SLUG[data.report]}`);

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

	const columns = $derived<DataTableColumn[]>(
		def.columns.map((c) => ({
			key: c.key,
			label: c.label,
			sortable: true,
			type: c.type ?? 'text',
			...(c.type === 'number' ? { align: 'right' as const } : { filter: 'text' as const }),
			...(c.sum ? { aggregate: 'sum' as const } : {}),
			...(c.key === def.groupBy ? { groupable: true } : {})
		}))
	);
	const loadExportRows = $derived(exportLoader<GlReportRow>(`${base}/export`, () => pageState.url.search));

	/* --- Pilih Data -------------------------------------------------------------------------------- */
	let pilihOpen = $state(false);
	let saving = $state(false);
	let f = $state({ tglStart: '', tglEnd: '', periode: '', accountNo: '', accountName: '' });
	function openPilih() {
		f = { ...data.pilihan };
		pilihOpen = true;
	}
	let accountOpen = $state(false);
	let accounts = $state<Perkiraan[]>([]);
	let loadingAccount = $state(false);
	async function openAccount() {
		if (accounts.length === 0) {
			loadingAccount = true;
			try {
				const res = await fetch(`${base}/lookup?kind=account`);
				if (!res.ok) throw new Error(String(res.status));
				accounts = await res.json();
			} catch {
				toast.error('Gagal memuat daftar perkiraan.');
				return;
			} finally {
				loadingAccount = false;
			}
		}
		accountOpen = true;
	}

	let preview = $state<string | null>(null);
	const showPrint = () => (preview = `${base}/cetak`);

	const cell = (row: GlReportRow, key: string, type?: string) => {
		const v = row[key];
		if (key === 'lineId') return String(v ?? '');
		return type === 'date' ? tgl(String(v)) : type === 'number' ? formatNumber(Number(v)) : String(v ?? '');
	};
</script>

<svelte:head>
	<title>{def.title} — KELANA ERP System</title>
</svelte:head>

<PageHeader title={def.title}>
	{#snippet actions()}
		<Button variant="outline" onclick={openPilih}><ListFilter /> Pilih Data</Button>
		<Button variant="outline" onclick={showPrint} disabled={!data.ready}><Printer /> Print Laporan</Button>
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
	<div class="border-b bg-muted/40 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Pilihan Data</div>
	<dl class="grid gap-x-6 gap-y-2 px-3 py-3 text-sm sm:grid-cols-4">
		{#if def.params === 'periode'}
			<div><dt class="text-xs text-muted-foreground">Periode</dt><dd class="font-medium">{bulan(data.pilihan.periode)}</dd></div>
		{:else}
			<div><dt class="text-xs text-muted-foreground">Mulai Tanggal</dt><dd class="font-medium">{tgl(data.pilihan.tglStart)}</dd></div>
			<div><dt class="text-xs text-muted-foreground">Sampai Dengan</dt><dd class="font-medium">{tgl(data.pilihan.tglEnd)}</dd></div>
		{/if}
		{#if def.params === 'range-account'}
			{#if data.ready}
				<div><dt class="text-xs text-muted-foreground">Perkiraan</dt><dd class="font-medium">{data.pilihan.accountNo} — {data.pilihan.accountName}</dd></div>
				<div><dt class="text-xs text-muted-foreground">Saldo Awal</dt><dd class="font-medium tabular-nums">{formatNumber(data.saldoAwal)}</dd></div>
			{:else}
				<div class="sm:col-span-2">
					<dt class="text-xs text-muted-foreground">Perkiraan</dt>
					<dd class="text-muted-foreground">Belum dipilih. Klik <strong>Pilih Data</strong>.</dd>
				</div>
			{/if}
		{/if}
	</dl>
</section>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		{def.printTitle} <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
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
		searchPlaceholder="Cari..."
	>
		{#snippet row(item: GlReportRow)}
			<TableRow class={item.header ? 'bg-muted/30 font-semibold' : undefined}>
				{#each def.columns as c (c.key)}
					<TableCell
						class={[
							c.type === 'number' ? 'text-right tabular-nums' : 'max-w-[280px] truncate',
							c.type === 'date' && 'whitespace-nowrap',
							c.key === 'saldoAkhir' && 'font-medium'
						]}
						title={c.type ? undefined : String(item[c.key] ?? '')}>{cell(item, c.key, c.type)}</TableCell
					>
				{/each}
			</TableRow>
		{/snippet}
	</DataTable>
	{#if data.report === 'trial'}
		<p class="mt-2 text-xs text-muted-foreground">Perkiraan induk (cetak tebal) tidak punya saldo sendiri, seperti di COT.</p>
	{/if}
</div>

<Dialog.Root bind:open={pilihOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Pilih Data — {def.title}</Dialog.Title>
			<Dialog.Description>Pilihan disimpan untuk user Anda.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/pilih"
			class="grid gap-4"
			use:enhance={({ cancel }) => {
				if (def.params === 'range-account' && !f.accountNo) {
					toast.error('Kode Perkiraan wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						pilihOpen = false;
						const url = new URL(pageState.url);
						url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else {
						toast.error(result.type === 'failure' ? ((result.data?.error as string) ?? 'Terjadi kesalahan.') : 'Terjadi kesalahan.');
					}
				};
			}}
		>
			{#if def.params === 'periode'}
				<div class="grid gap-1.5">
					<Label for="gl-periode">Periode *</Label>
					<Input id="gl-periode" name="periode" type="month" bind:value={f.periode} required />
				</div>
			{:else}
				<div class="grid gap-1.5">
					<Label for="gl-tgl1">Mulai Tanggal *</Label>
					<DateField id="gl-tgl1" name="tglStart" bind:value={f.tglStart} required />
				</div>
				<div class="grid gap-1.5">
					<Label for="gl-tgl2">Sampai Dengan *</Label>
					<DateField id="gl-tgl2" name="tglEnd" bind:value={f.tglEnd} required />
				</div>
			{/if}
			{#if def.params === 'range-account'}
				<input type="hidden" name="accountNo" value={f.accountNo} />
				<div class="grid min-w-0 gap-1.5">
					<Label>Kode Perkiraan *</Label>
					<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={loadingAccount} onclick={openAccount}>
						<span class="truncate">{f.accountNo ? `${f.accountNo} — ${f.accountName}` : 'Pilih perkiraan…'}</span>
						{#if loadingAccount}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
					</Button>
				</div>
			{/if}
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

{#if def.params === 'range-account'}
	<LookupPickerDialog
		bind:open={accountOpen}
		title="Daftar Perkiraan"
		rows={accounts}
		keyField="accountNo"
		selectedKey={f.accountNo}
		allowClear={false}
		columns={[
			{ key: 'accountNo', label: 'Kode Perkiraan#' },
			{ key: 'accountName', label: 'Nama Perkiraan' },
			{ key: 'tipeAccount', label: 'Tipe Account' },
			{ key: 'currId', label: 'Curr ID' }
		]}
		onSelect={(r) => {
			if (!r) return;
			f.accountNo = r.accountNo;
			f.accountName = r.accountName;
		}}
	/>
{/if}

<PrintPreviewDialog bind:src={preview} title={def.title} />
