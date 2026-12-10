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
	import Undo from '@lucide/svelte/icons/undo-2';
	import List from '@lucide/svelte/icons/list';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import BayarFormDialog from './bayar-form-dialog.svelte';
	import BayarLineDialog from './bayar-line-dialog.svelte';
	import { BAYAR, type Bayar, type BayarLine, type BayarSide, type BayarTab, type BayarTotals } from '$lib/types/bayar';
	import type { MemberInfo } from '$lib/types/member';
	import type { PaginatedResult } from '$lib/types';

	let {
		data
	}: {
		data: {
			side: BayarSide;
			memberId: number;
			member: MemberInfo | null;
			tab: BayarTab;
			result: PaginatedResult<Bayar> & { totals: BayarTotals };
			isAdmin: boolean;
			bayarId: string | null;
			selected: Bayar | null;
			lines: BayarLine[];
		};
	} = $props();

	const meta = $derived(BAYAR[data.side]);
	const isDraft = $derived(data.tab === 'draft');
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};

	/** grid1 of the old draft / History controller (History adds the voucher Approved gave). */
	const columns = $derived<DataTableColumn[]>([
		...(isDraft ? [] : [{ key: 'buktiId', label: 'Bukti ID#', sortable: true, filter: 'text' as const, hideable: false }]),
		{ key: 'tipeDokumen', label: 'Tipe Dokumen', sortable: true, filter: 'text' },
		{ key: 'tgl', label: 'Tanggal', sortable: true, type: 'date' },
		{ key: 'kasBank', label: 'Account Kas/Bank', sortable: true, filter: 'text' },
		{ key: 'kasBankName', label: 'Nama Kas/Bank', sortable: true, filter: 'text' },
		{ key: 'partyName', label: `Nama ${meta.party}`, sortable: true, filter: 'text' },
		{ key: 'nilaiPembayaran', label: 'Nilai Pembayaran Rp.', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'nilaiDoc', label: `Total ${meta.docLabel} Rp.`, sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'nilaiLain', label: 'Total Lain-lain Rp.', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'nilaiSelisih', label: 'Selisih Rp.', sortable: true, type: 'number', align: 'right', aggregate: 'sum' },
		{ key: 'keterangan', label: 'Keterangan', sortable: true, filter: 'text' }
	]);
	const loadExportRows = $derived(exportLoader<Bayar>(`${meta.path}/export`, () => pageState.url.search));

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
	const switchTab = (tab: BayarTab) => go({ tab, bayar: null }, ['page', 'sortBy', 'sortDir', 'search', 'focus']);

	let formOpen = $state(false);
	let formItem = $state<Bayar | null>(null);
	function openForm(item: Bayar | null) {
		formItem = item;
		formOpen = true;
	}

	/* --- Detail popup (`?bayar=`) ---------------------------------------------------------------- */
	let detailOpen = $state(false);
	async function openDetail(item: Bayar) {
		if (data.bayarId !== item.id) await go({ bayar: item.id });
		detailOpen = true;
	}
	function closeDetail(open: boolean) {
		if (open) return;
		detailOpen = false;
		if (data.bayarId) go({ bayar: null });
	}
	const editable = $derived(isDraft && data.selected !== null);
	let lineOpen = $state(false);
	let lineItem = $state<BayarLine | null>(null);
	function openLine(l: BayarLine | null) {
		lineItem = l;
		lineOpen = true;
	}

	/* --- Actions --------------------------------------------------------------------------------- */
	type Action = 'delete' | 'approve' | 'unapprove' | 'lineDelete';
	let target = $state<Bayar | null>(null);
	let targetLine = $state<BayarLine | null>(null);
	let pending = $state<Action>('approve');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: Action, item: Bayar, line: BayarLine | null = null) {
		pending = action;
		target = item;
		targetLine = line;
		confirmOpen = true;
	}
	const CONFIRM = $derived<Record<Action, { title: string; label: string }>>({
		delete: { title: 'Hapus pembayaran ini?', label: 'Hapus' },
		approve: { title: 'Yakin mau diproses ?', label: 'Proses' },
		unapprove: { title: 'Yakin mau di Un-Approved ?', label: 'Un-Approve' },
		lineDelete: { title: 'Yakin mau dihapuskan ?', label: 'Hapus' }
	});
	const describe = (a: Action, b: Bayar | null, l: BayarLine | null) => {
		if (!b) return '';
		const who = `${b.partyName} (${tgl(b.tgl)}, ${formatNumber(b.nilaiPembayaran)})`;
		if (a === 'delete') return `Pembayaran ${who} beserta semua detailnya akan dihapus.`;
		if (a === 'approve') return `Pembayaran ${who} dijurnal ke GL, diberi nomor voucher dan pindah ke History. Setelah ini tidak bisa diedit lagi.`;
		if (a === 'unapprove') return `Jurnal GL ${b.buktiId} dihapus dan pembayaran ${who} kembali ke draft.`;
		return l ? `Detail ${l.jenisDokumen === 'ACCOUNT' ? `${l.accountId} — ${l.accountName}` : l.buktiId} akan dihapus.` : '';
	};
	const OK: Record<Action, string> = {
		delete: 'Pembayaran dihapus.',
		approve: 'Berhasil.',
		unapprove: 'Berhasil.',
		lineDelete: 'Detail dihapus.'
	};
	const lineSums = $derived({
		doc: data.lines.reduce((a, l) => a + l.nilaiDocRp, 0),
		lain: data.lines.reduce((a, l) => a + l.nilaiLainRp, 0)
	});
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
			<Button onclick={() => openForm(null)}><Plus /> Tambah Pembayaran</Button>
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
	{#each [{ id: 'draft', label: 'Pembayaran' }, { id: 'history', label: 'History' }] as t (t.id)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => switchTab(t.id as BayarTab)}>{t.label}</button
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
		searchPlaceholder={`Cari bukti, tipe, kas/bank, ${meta.party.toLowerCase()}, keterangan...`}
	>
		{#snippet row(item: Bayar)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => (isDraft ? openForm(item) : openDetail(item))} class="cursor-default">
							{#if !isDraft}<TableCell class="font-medium whitespace-nowrap">{item.buktiId}</TableCell>{/if}
							<TableCell class="whitespace-nowrap">{item.tipeDokumen}</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(item.tgl)}</TableCell>
							<TableCell class="whitespace-nowrap">{item.kasBank}</TableCell>
							<TableCell class="max-w-[200px] truncate" title={item.kasBankName}>{item.kasBankName}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={`${item.partyId} — ${item.partyName}`}>{item.partyName}</TableCell>
							<TableCell class="text-right font-medium tabular-nums">{formatNumber(item.nilaiPembayaran)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.nilaiDoc)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.nilaiLain)}</TableCell>
							<TableCell class={['text-right tabular-nums', item.nilaiSelisih !== 0 && 'text-destructive']}>{formatNumber(item.nilaiSelisih)}</TableCell>
							<TableCell class="max-w-[240px] truncate" title={item.keterangan}>{item.keterangan}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if isDraft}
						<ContextMenu.Item onSelect={() => openForm(item)}><Pencil /> Edit</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => openDetail(item)}><List /> Detail</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ask('approve', item)}><Check /> Approved Dokumen Pembayaran {meta.docLabel}</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item class="text-destructive" onSelect={() => ask('delete', item)}><Trash /> Delete</ContextMenu.Item>
					{:else}
						<ContextMenu.Item onSelect={() => openDetail(item)}><List /> Lihat Detail</ContextMenu.Item>
						{#if data.isAdmin}
							<ContextMenu.Separator />
							<ContextMenu.Item class="text-destructive" onSelect={() => ask('unapprove', item)}><Undo /> Un-Approved Dokumen Pembayaran {meta.docLabel}</ContextMenu.Item>
						{/if}
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		{#if isDraft}
			Pembayaran yang belum di-approve. Klik kanan → Edit / Detail / Approved Dokumen / Delete, atau klik dua kali untuk Edit.
		{:else}
			Pembayaran yang sudah di-approve dan dijurnal. Klik kanan → Lihat Detail{data.isAdmin ? ' / Un-Approved' : ''}, atau klik dua kali.
		{/if}
	</p>
</div>

{#if isDraft}
	<BayarFormDialog bind:open={formOpen} item={formItem} side={data.side} />
	{#if data.selected}
		<BayarLineDialog bind:open={lineOpen} side={data.side} bayar={data.selected} line={lineItem} />
	{/if}
{/if}

<Dialog.Root bind:open={detailOpen} onOpenChange={closeDetail}>
	<Dialog.Content class="max-h-[94vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,96vw)]">
		<Dialog.Header>
			<Dialog.Title>{data.selected ? `${data.selected.buktiId !== '-' ? `${data.selected.buktiId} · ` : ''}${data.selected.partyName}` : ''} — Detail Pembayaran</Dialog.Title>
			<Dialog.Description>
				{#if data.selected}
					{@const b = data.selected}
					{b.tipeDokumen} · {tgl(b.tgl)} · {b.kasBank} {b.kasBankName} · Nilai Pembayaran {formatNumber(b.nilaiPembayaran)} · Selisih
					<span class={b.nilaiSelisih !== 0 ? 'text-destructive' : ''}>{formatNumber(b.nilaiSelisih)}</span>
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
						<th class="px-3 py-2 font-medium">Jenis</th>
						<th class="px-3 py-2 font-medium">Faktur ID#</th>
						<th class="px-3 py-2 font-medium">Account</th>
						<th class="px-3 py-2 font-medium">Curr</th>
						<th class="px-3 py-2 text-right font-medium">Nilai Original</th>
						<th class="px-3 py-2 text-right font-medium">Nilai Pembayaran</th>
						<th class="px-3 py-2 text-right font-medium">Curr.Rate</th>
						<th class="px-3 py-2 text-right font-medium">Total {meta.docLabel} Rp.</th>
						<th class="px-3 py-2 text-right font-medium">Total Lain-lain Rp.</th>
						{#if editable}<th class="px-3 py-2"><span class="sr-only">Aksi</span></th>{/if}
					</tr>
				</thead>
				<tbody>
					{#each data.lines as l (l.id)}
						<tr class="border-b last:border-0 hover:bg-muted/40" ondblclick={() => editable && openLine(l)}>
							<td class="px-3 py-1.5 whitespace-nowrap">{l.jenisDokumen}{l.statusDP === '1' ? ' (UM)' : ''}</td>
							<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.jenisDokumen === 'ACCOUNT' ? '' : l.buktiId}</td>
							<td class="max-w-[280px] truncate px-3 py-1.5" title={`${l.accountId} — ${l.accountName}`}>{l.accountId} — {l.accountName}</td>
							<td class="px-3 py-1.5">{l.currId}</td>
							{@render num(l.nilaiAsli)}
							{@render num(l.nilaiPembayaran)}
							{@render num(l.currRate)}
							{@render num(l.nilaiDocRp)}
							{@render num(l.nilaiLainRp, l.nilaiLainRp < 0 ? 'text-destructive' : '')}
							{#if editable && data.selected}
								{@const b = data.selected}
								<td class="px-2 py-1 text-right whitespace-nowrap">
									<Button size="icon" variant="ghost" class="size-7" aria-label="Edit detail" onclick={() => openLine(l)}><Pencil /></Button>
									<Button size="icon" variant="ghost" class="size-7 text-destructive" aria-label="Hapus detail" onclick={() => ask('lineDelete', b, l)}><Trash /></Button>
								</td>
							{/if}
						</tr>
					{:else}
						<tr>
							<td colspan="10" class="px-3 py-6 text-center text-muted-foreground">
								{editable ? 'Belum ada detail. Klik Tambah Detail.' : 'Tidak ada detail.'}
							</td>
						</tr>
					{/each}
				</tbody>
				{#if data.lines.length}
					<tfoot class="sticky bottom-0 bg-muted">
						<tr class="font-medium">
							<td class="px-3 py-2" colspan="7">Total ({formatNumber(data.lines.length)} detail)</td>
							{@render num(lineSums.doc)}
							{@render num(lineSums.lain)}
							{#if editable}<td></td>{/if}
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
				if (action === 'delete' || action === 'approve' || action === 'unapprove') {
					detailOpen = false;
					await go({ bayar: null });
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
