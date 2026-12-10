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
	import { toast } from '$lib/components/ui/sonner';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Check from '@lucide/svelte/icons/check';
	import List from '@lucide/svelte/icons/list';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import GlJurnalFormDialog from './gl-jurnal-form-dialog.svelte';
	import GlJurnalLineDialog from './gl-jurnal-line-dialog.svelte';
	import { GL, PEMINDAHBUKUAN, type GlAccount, type GlFlags, type GlJurnal, type GlKind, type GlLine, type GlTab, type GlTotals } from '$lib/types/gl-jurnal';
	import type { MemberInfo } from '$lib/types/member';
	import type { PaginatedResult } from '$lib/types';

	let {
		data
	}: {
		data: {
			kind: GlKind;
			memberId: number;
			member: MemberInfo | null;
			tab: GlTab;
			result: PaginatedResult<GlJurnal> & { totals: GlTotals };
			flags: GlFlags;
			defaultAccount: GlAccount | null;
			jurnalId: string | null;
			selected: GlJurnal | null;
			lines: GlLine[];
		};
	} = $props();

	const meta = $derived(GL[data.kind]);
	const kasBank = $derived(meta.dir !== null);
	const isDraft = $derived(data.tab === 'draft');
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};

	/** grid1 of the old draft / History controllers. */
	const columns = $derived<DataTableColumn[]>([
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'noVoucher', label: 'No Voucher#', sortable: true, filter: 'text', hideable: false },
		...(kasBank
			? [
					{ key: 'jenisTransaksi', label: 'Jenis Transaksi', sortable: true, filter: 'text' as const },
					{ key: 'accountId', label: meta.accountLabel, sortable: true, filter: 'text' as const },
					{ key: 'accountName', label: `Nama ${meta.accountType === 'BANK' ? 'Bank' : 'Kas'}`, sortable: true, filter: 'text' as const },
					{ key: 'currId', label: 'Curr', sortable: true, filter: 'text' as const },
					{ key: 'rateRp', label: 'Rate Rp.', sortable: true, type: 'number' as const, align: 'right' as const },
					{ key: 'partyName', label: `Nama ${meta.party}`, sortable: true, filter: 'text' as const },
					{ key: 'nilai', label: meta.nilaiLabel, sortable: true, type: 'number' as const, align: 'right' as const },
					{ key: 'nilaiRp', label: meta.dir === 'in' ? 'Debet Rp' : 'Kredit Rp', sortable: true, type: 'number' as const, align: 'right' as const, aggregate: 'sum' as const }
				]
			: []),
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' },
		{ key: 'totalDebet', label: 'Total Debet', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'totalKredit', label: 'Total Kredit', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'totalBalance', label: 'Total Balance', sortable: true, type: 'number', align: 'right', aggregate: 'sum' }
	]);
	const loadExportRows = $derived(exportLoader<GlJurnal>(`${meta.path}/export`, () => pageState.url.search));

	function go(params: Record<string, string | null>, reset: string[] = []) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		for (const k of reset) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}
	// `tab` is always set, never removed: a bare path would be sent back to the last query ($lib/grid-state).
	const switchTab = (tab: GlTab) => go({ tab, jurnal: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	let formOpen = $state(false);
	let formItem = $state<GlJurnal | null>(null);
	function openForm(item: GlJurnal | null) {
		formItem = item;
		formOpen = true;
	}

	/* --- Detail popup (`?jurnal=`) --------------------------------------------------------------- */
	let detailOpen = $state(false);
	async function openDetail(item: GlJurnal) {
		if (data.jurnalId !== item.id) await go({ jurnal: item.id });
		detailOpen = true;
	}
	function closeDetail(open: boolean) {
		if (open) return;
		detailOpen = false;
		if (data.jurnalId) go({ jurnal: null });
	}
	const editable = $derived(isDraft && data.selected !== null);
	let lineOpen = $state(false);
	let lineItem = $state<GlLine | null>(null);
	function openLine(l: GlLine | null) {
		lineItem = l;
		lineOpen = true;
	}
	const lineSums = $derived({
		debet: data.lines.reduce((a, l) => a + l.debet, 0),
		kredit: data.lines.reduce((a, l) => a + l.kredit, 0),
		debetRp: data.lines.reduce((a, l) => a + l.debetRp, 0),
		kreditRp: data.lines.reduce((a, l) => a + l.kreditRp, 0)
	});

	/* --- Actions --------------------------------------------------------------------------------- */
	type Action = 'delete' | 'approve' | 'lineDelete';
	let target = $state<GlJurnal | null>(null);
	let targetLine = $state<GlLine | null>(null);
	let pending = $state<Action>('approve');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: Action, item: GlJurnal, line: GlLine | null = null) {
		pending = action;
		target = item;
		targetLine = line;
		confirmOpen = true;
	}
	const CONFIRM: Record<Action, { title: string; label: string }> = {
		delete: { title: 'Hapus jurnal ini?', label: 'Hapus' },
		approve: { title: 'Yakin data ini mau di-proses ?', label: 'Proses' },
		lineDelete: { title: 'Yakin mau dihapuskan ?', label: 'Hapus' }
	};
	const describe = (a: Action, j: GlJurnal | null, l: GlLine | null) => {
		if (!j) return '';
		const who = `${j.noVoucher} (${tgl(j.tgl)})`;
		if (a === 'delete') return `Jurnal ${who} beserta semua detailnya akan dihapus.`;
		if (a === 'approve') {
			const pindah = kasBank && j.jenisTransaksi === PEMINDAHBUKUAN ? ` Jurnal lawan di ${j.lawanId} ${j.lawanName} dibuat otomatis.` : '';
			return `Jurnal ${who} di-posting dan pindah ke History.${pindah} Setelah ini tidak bisa diedit lagi.`;
		}
		return l ? `Detail line ${l.lineNo} — ${l.accountId} ${l.accountName} akan dihapus.` : '';
	};
	const OK: Record<Action, string> = { delete: 'Jurnal dihapus.', approve: 'Berhasil.', lineDelete: 'Detail dihapus.' };
</script>

<svelte:head>
	<title>{meta.title} — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet num(v: number, cls = '')}
	<td class={['px-3 py-1.5 text-right whitespace-nowrap tabular-nums', cls]}>{formatNumber(v)}</td>
{/snippet}

<PageHeader title={meta.title}>
	{#snippet actions()}
		{#if isDraft}
			<Button onclick={() => openForm(null)}><Plus /> Tambah Jurnal</Button>
		{:else}
			<Button variant="outline" onclick={() => invalidateAll()}><RefreshCw /> Refresh</Button>
		{/if}
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [{ id: 'draft', label: meta.title }, { id: 'history', label: 'History' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as GlTab)}>{t.label}</button
		>
	{/each}
</div>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		{isDraft ? meta.title : `History ${meta.title}`} <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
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
		searchPlaceholder={kasBank ? `Cari voucher, jenis, account, ${meta.party?.toLowerCase()}, keterangan...` : 'Cari voucher, keterangan...'}
	>
		{#snippet row(item: GlJurnal)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isDraft ? openForm(item) : openDetail(item))} class="cursor-default">
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="font-medium whitespace-nowrap">{item.noVoucher}</TableCell>
							{#if kasBank}
								<TableCell class="whitespace-nowrap">{item.jenisTransaksi}</TableCell>
								<TableCell class="whitespace-nowrap">{item.accountId}</TableCell>
								<TableCell class="max-w-[200px] truncate" title={item.accountName}>{item.accountName}</TableCell>
								<TableCell>{item.currId}</TableCell>
								<TableCell class="text-right tabular-nums">{formatNumber(item.rateRp)}</TableCell>
								<TableCell class="max-w-[220px] truncate" title={item.partyName}>{item.partyName}</TableCell>
								<TableCell class="text-right tabular-nums">{formatNumber(item.nilai)}</TableCell>
								<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.nilaiRp)}</TableCell>
							{/if}
							<TableCell class="max-w-[280px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalDebet)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.totalKredit)}</TableCell>
							<TableCell class={['text-right tabular-nums', item.totalBalance !== 0 && 'text-destructive']}>{formatNumber(item.totalBalance)}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openForm(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => openDetail(item)}><List /> Detail</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('approve', item)}><Check /> Approved</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('delete', item)}><Trash /> Delete</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openDetail(item)}><List /> Lihat Detail</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			Jurnal yang belum di-approve. Klik kanan → Edit / Detail / Approved / Delete, atau klik dua kali untuk Edit.
		{:else}
			Jurnal yang sudah di-approve (posted). Klik kanan → Lihat Detail, atau klik dua kali.
		{/if}
	</p>
</div>

{#if isDraft}
	<GlJurnalFormDialog bind:open={formOpen} item={formItem} kind={data.kind} defaultAccount={data.defaultAccount} />
	{#if data.selected}
		<GlJurnalLineDialog bind:open={lineOpen} kind={data.kind} jurnal={data.selected} line={lineItem} flags={data.flags} />
	{/if}
{/if}

<Dialog.Root bind:open={detailOpen} onOpenChange={closeDetail}>
	<Dialog.Content class="max-h-[94vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-[min(1300px,96vw)]">
		<Dialog.Header>
			<Dialog.Title>{data.selected?.noVoucher ?? ''} — Detail Jurnal</Dialog.Title>
			<Dialog.Description>
				{#if data.selected}
					{@const j = data.selected}
					{tgl(j.tgl)}
					{#if kasBank}
						· {j.jenisTransaksi} · {j.accountId} {j.accountName} · {meta.nilaiLabel} {j.currId} {formatNumber(j.nilai)}
						{#if j.jenisTransaksi === PEMINDAHBUKUAN}· Lawan {j.lawanId} {j.lawanName}{/if}
						{#if j.partyName}· {j.partyName}{/if}
					{/if}
					· {j.keterangan} · Total Debet {formatNumber(j.totalDebet)} · Total Kredit {formatNumber(j.totalKredit)} · Balance
					<span class={j.totalBalance !== 0 ? 'text-destructive' : ''}>{formatNumber(j.totalBalance)}</span>
				{/if}
			</Dialog.Description>
		</Dialog.Header>
		{#if editable}
			<div class="flex flex-wrap items-center gap-3">
				<Button size="sm" onclick={() => openLine(null)}><Plus /> Tambah Detail</Button>
				<span class="text-xs text-muted-foreground">Klik dua kali baris (atau ikon pensil) untuk Edit detail; ikon tempat sampah untuk Hapus.</span>
			</div>
		{/if}
		<div class="max-h-[60vh] overflow-auto rounded-md border">
			<table class="w-full text-sm">
				<thead class="sticky top-0 z-10 bg-background">
					<tr class="border-b text-left text-muted-foreground">
						<th class="px-3 py-2 font-medium">Line</th>
						<th class="px-3 py-2 font-medium">Account</th>
						{#if kasBank}<th class="px-3 py-2 font-medium">Curr</th><th class="px-3 py-2 text-right font-medium">Rate</th>{/if}
						<th class="px-3 py-2 text-right font-medium">Debet</th>
						{#if kasBank}<th class="px-3 py-2 text-right font-medium">Debet Rp</th>{/if}
						<th class="px-3 py-2 text-right font-medium">Kredit</th>
						{#if kasBank}<th class="px-3 py-2 text-right font-medium">Kredit Rp</th>{/if}
						<th class="px-3 py-2 font-medium">Keterangan</th>
						{#if kasBank}
							<th class="px-3 py-2 font-medium">No.Faktur</th>
							<th class="px-3 py-2 text-right font-medium">Nilai Tagihan</th>
							<th class="px-3 py-2 text-right font-medium">Nilai Penyelesaian</th>
						{/if}
						{#if data.flags.flagCC}<th class="px-3 py-2 font-medium">Cost Center</th>{/if}
						{#if data.flags.flagCF}<th class="px-3 py-2 font-medium">Cash Flow</th>{/if}
						{#if editable}<th class="px-3 py-2"><span class="sr-only">Aksi</span></th>{/if}
					</tr>
				</thead>
				<tbody>
					{#each data.lines as l (l.id)}
						<tr class="border-b last:border-0 hover:bg-muted/40" ondblclick={() => editable && openLine(l)}>
							<td class="px-3 py-1.5 tabular-nums">{l.lineNo}</td>
							<td class="max-w-[280px] truncate px-3 py-1.5" title={`${l.accountId} — ${l.accountName}`}>{l.accountId} — {l.accountName}</td>
							{#if kasBank}<td class="px-3 py-1.5">{l.currId}</td>{@render num(l.rateRp)}{/if}
							{@render num(l.debet)}
							{#if kasBank}{@render num(l.debetRp)}{/if}
							{@render num(l.kredit)}
							{#if kasBank}{@render num(l.kreditRp)}{/if}
							<td class="max-w-[260px] truncate px-3 py-1.5" title={l.keterangan}>{l.keterangan}</td>
							{#if kasBank}
								<td class="px-3 py-1.5 whitespace-nowrap">{l.noFaktur}</td>
								{@render num(l.nilaiTagihan)}
								{@render num(l.nilaiPembayaran)}
							{/if}
							{#if data.flags.flagCC}<td class="px-3 py-1.5">{l.ccName || l.cc}</td>{/if}
							{#if data.flags.flagCF}<td class="px-3 py-1.5">{l.cfName || l.cf}</td>{/if}
							{#if editable && data.selected}
								{@const j = data.selected}
								<td class="px-2 py-1 text-right whitespace-nowrap">
									<Button size="icon" variant="ghost" class="size-7" aria-label="Edit detail" onclick={() => openLine(l)}><Pencil /></Button>
									<Button size="icon" variant="ghost" class="size-7 text-destructive" aria-label="Hapus detail" onclick={() => ask('lineDelete', j, l)}><Trash /></Button>
								</td>
							{/if}
						</tr>
					{:else}
						<tr>
							<td colspan="16" class="px-3 py-6 text-center text-muted-foreground">
								{editable ? 'Belum ada detail. Klik Tambah Detail.' : 'Tidak ada detail.'}
							</td>
						</tr>
					{/each}
				</tbody>
				{#if data.lines.length}
					<tfoot class="sticky bottom-0 bg-muted">
						<tr class="font-medium">
							<td class="px-3 py-2" colspan={kasBank ? 4 : 2}>Total ({formatNumber(data.lines.length)} detail)</td>
							{@render num(lineSums.debet)}
							{#if kasBank}{@render num(lineSums.debetRp)}{/if}
							{@render num(lineSums.kredit)}
							{#if kasBank}{@render num(lineSums.kreditRp)}{/if}
							<td colspan="16"></td>
						</tr>
					</tfoot>
				{/if}
			</table>
		</div>
		<Dialog.Footer>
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
		return async ({ result }) => {
			busy = false;
			confirmOpen = false;
			if (result.type === 'success') {
				toast.success((result.data as { pesan?: string })?.pesan ?? OK[action]);
				if (action === 'delete' || action === 'approve') {
					detailOpen = false;
					await go({ jurnal: null });
				}
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="id" value={target?.id ?? ''} />
	<input type="hidden" name="lineId" value={targetLine?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={CONFIRM[pending].title}
	description={describe(pending, target, targetLine)}
	confirmLabel={CONFIRM[pending].label}
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => actionForm?.requestSubmit()}
/>
