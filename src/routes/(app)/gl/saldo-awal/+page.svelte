<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import CalendarSearch from '@lucide/svelte/icons/calendar-search';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { formatNumber } from '$lib/format';
	import type { SaldoAwalRow } from '$lib/server/repositories/saldo-awal-gl';

	let { data } = $props();

	const BULAN = 'Jan';
	const periodeLabel = $derived(`${BULAN}-${data.tahun}`);
	const money = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

	/** SaldoAwal_GL1 grid1 (Periode is the same on every row, so it sits in the heading). */
	const columns: DataTableColumn[] = [
		{ key: 'id', label: 'Kode Perkiraan', sortable: true, filter: 'text', hideable: false },
		{ key: 'accountName', label: 'Nama Perkiraan', sortable: true, filter: 'text' },
		{ key: 'currId', label: 'Curr ID', sortable: true, filter: 'text', groupable: true },
		{ key: 'rateRp', label: 'Rate RP', sortable: true, filter: 'text', type: 'number', align: 'right' },
		{ key: 'saldoAwal', label: 'Saldo Awal', sortable: true, filter: 'text', type: 'number', align: 'right' },
		{ key: 'saldoAwalRp', label: 'Saldo Awal Rp', sortable: true, filter: 'text', type: 'number', align: 'right' }
	];

	/** The years to offer: those with data, plus the shown one. */
	const years = $derived([...new Set([data.tahun, ...data.years])].sort((a, b) => b - a));
	function pickTahun(t: number) {
		const url = new URL(pageState.url);
		url.searchParams.set('tahun', String(t));
		for (const k of ['page', 'focus']) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}

	/* --- Retrieve (dialog_tahun) ---------------------------------------------------------- */
	let retrieveOpen = $state(false);
	let retrieving = $state(false);
	let tahunInput = $state('');

	/* --- Edit -------------------------------------------------------------------------------- */
	let picked = $state<string | null>(null);
	let editing = $state<SaldoAwalRow | null>(null);
	let editOpen = $state(false);
	let saving = $state(false);
	let saldo = $state<number | null>(0);
	let rate = $state<number | null>(1);
	const isRp = $derived(editing?.currId === 'RP');
	/** The old Calculate rule, shown live. */
	const saldoRp = $derived((saldo ?? 0) * (isRp ? 1 : (rate ?? 0)));

	function openEdit(item: SaldoAwalRow) {
		picked = item.id;
		editing = item;
		saldo = item.saldoAwal;
		rate = item.currId === 'RP' ? 1 : item.rateRp;
		editOpen = true;
	}
</script>

<svelte:head>
	<title>Saldo Awal GL — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Saldo Awal GL">
	{#snippet actions()}
		<Button
			onclick={() => {
				tahunInput = String(data.tahun);
				retrieveOpen = true;
			}}
		>
			<CalendarSearch /> Retrieve
		</Button>
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4">
	<div class="mb-2 flex flex-wrap items-center gap-3">
		<h2 class="text-sm font-semibold tracking-wide uppercase">
			Neraca Awal · Periode {periodeLabel} <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
		</h2>
		<div class="flex flex-wrap gap-1.5">
			{#each years as y (y)}
				<Button size="sm" variant={y === data.tahun ? 'default' : 'outline'} onclick={() => pickTahun(y)}>{y}</Button>
			{/each}
		</div>
	</div>

	{#if data.result.total === 0}
		<div class="mb-3 rounded-md border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm">
			Belum ada saldo awal untuk tahun {data.tahun}. Klik <strong>Retrieve</strong> untuk membuat baris saldo 0 bagi semua perkiraan posting yang aktif.
		</div>
	{/if}

	<DataTable
		pageSizes={[15, 30, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari kode, nama perkiraan, mata uang..."
	>
		{#snippet row(item: SaldoAwalRow)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow
							{...props}
							onclick={() => (picked = item.id)}
							ondblclick={() => openEdit(item)}
							data-state={picked === item.id ? 'selected' : undefined}
							class="cursor-default"
						>
							<TableCell class="font-medium tabular-nums">{item.id}</TableCell>
							<TableCell>{item.accountName}</TableCell>
							<TableCell>{item.currId}</TableCell>
							<TableCell class="text-right tabular-nums">{money(item.rateRp)}</TableCell>
							<TableCell class="text-right tabular-nums">{money(item.saldoAwal)}</TableCell>
							<TableCell class="text-right tabular-nums">{money(item.saldoAwalRp)}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<div class="mt-2 flex flex-wrap justify-end gap-6 text-sm">
		<span>Total Saldo Awal: <strong class="tabular-nums">{money(data.result.sumSaldoAwal)}</strong></span>
		<span>Total Saldo Awal Rp: <strong class="tabular-nums">{money(data.result.sumSaldoAwalRp)}</strong></span>
	</div>
	<p class="mt-1 text-xs text-muted-foreground">Total dihitung dari semua baris (sesuai filter), bukan hanya halaman ini. Klik kanan (atau klik dua kali) baris → Edit.</p>
</div>

<!-- Retrieve: the old dialog_tahun -->
<Dialog.Root bind:open={retrieveOpen}>
	<Dialog.Content class="sm:max-w-sm">
		<Dialog.Header>
			<Dialog.Title>Retrieve Saldo Awal</Dialog.Title>
			<Dialog.Description>Membuat baris saldo 0 untuk perkiraan posting aktif yang belum ada di tahun itu. Saldo yang sudah diisi tidak berubah.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/retrieve"
			class="grid gap-4"
			use:enhance={() => {
				retrieving = true;
				return async ({ result }) => {
					retrieving = false;
					if (result.type === 'success') {
						const r = result.data as { tahun: number; added: number };
						toast.success(r.added ? `${formatNumber(r.added)} perkiraan ditambahkan ke saldo awal ${r.tahun}.` : `Saldo awal ${r.tahun} sudah lengkap.`);
						retrieveOpen = false;
						if (r.tahun !== data.tahun) await pickTahun(r.tahun);
						else await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<div class="grid gap-1.5">
				<Label for="sa-tahun">Tahun *</Label>
				<Input id="sa-tahun" name="tahun" type="number" min={data.tahunMin} max={data.tahunMax} bind:value={tahunInput} required />
				<p class="text-xs text-muted-foreground">{data.tahunMin} – {data.tahunMax}. Periode = Januari tahun tersebut.</p>
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (retrieveOpen = false)} disabled={retrieving}>Batal</Button>
				<Button type="submit" disabled={retrieving}>
					{#if retrieving}<LoaderCircle class="animate-spin" />{/if}
					Retrieve
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={editOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Edit Saldo Awal</Dialog.Title>
			<Dialog.Description>
				Periode {periodeLabel} · {editing?.id} — {editing?.accountName} · {editing?.currId}
			</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/save"
			class="grid gap-4"
			use:enhance={() => {
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success('Saldo awal diperbarui.');
						editOpen = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="tahun" value={data.tahun} />
			<input type="hidden" name="accountNo" value={editing?.id ?? ''} />
			{#if !isRp}
				<div class="grid gap-1.5">
					<Label for="sa-rate">Rate RP *</Label>
					<MaskedNumberInput id="sa-rate" name="rateRp" bind:value={rate} decimals={2} maxIntegerDigits={16} class="text-right" />
				</div>
			{/if}
			<div class="grid gap-1.5">
				<Label for="sa-saldo">Saldo Awal *</Label>
				<MaskedNumberInput id="sa-saldo" name="saldoAwal" bind:value={saldo} decimals={2} maxIntegerDigits={16} allowNegative class="text-right" />
				<p class="text-xs text-muted-foreground">Boleh minus untuk saldo kredit.</p>
			</div>
			{#if !isRp}
				<div class="grid gap-1.5">
					<Label>Saldo Awal Rp</Label>
					<div class="rounded-md border bg-muted px-3 py-2 text-right text-sm tabular-nums">{money(saldoRp)}</div>
				</div>
			{/if}
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (editOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
