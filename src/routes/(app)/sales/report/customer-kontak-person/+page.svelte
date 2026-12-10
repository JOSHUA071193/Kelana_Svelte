<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import type { KontakPersonRow } from '$lib/types/report-kontak-person';

	let { data } = $props();

	const ALL = 'all';
	const columns: DataTableColumn[] = [
		{ key: 'namaSalesman', label: 'Nama Salesman', sortable: true, filter: 'text', groupable: true, hideable: false },
		{ key: 'customerId', label: 'Customer#', sortable: true, filter: 'text' },
		{ key: 'customerName', label: 'Nama Customer', sortable: true, filter: 'text', groupable: true },
		{ key: 'kontakPerson', label: 'Kontak Person', sortable: true, filter: 'text' },
		{ key: 'jabatan', label: 'Jabatan', sortable: true, filter: 'text' },
		{ key: 'email', label: 'Email', sortable: true, filter: 'text' },
		{ key: 'phone', label: 'Phone', sortable: true, filter: 'text' }
	];

	const loadExportRows = $derived(exportLoader<KontakPersonRow>('/sales/report/customer-kontak-person/export', () => pageState.url.search));

	const current = $derived(data.salesmen.find((x) => x.id === data.salesman));
	function pickSalesman(v: string) {
		const url = new URL(pageState.url);
		if (v === ALL) url.searchParams.delete('salesman');
		else url.searchParams.set('salesman', v);
		url.searchParams.delete('page');
		goto(url, { keepFocus: true, noScroll: true });
	}
</script>

<svelte:head>
	<title>Customer Kontak Person — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Customer Kontak Person">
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

<section class="mt-4 flex flex-wrap items-end gap-3 rounded-md border px-3 py-3">
	<div class="grid min-w-64 gap-1.5">
		<Label for="kp-salesman">Salesman</Label>
		<Select.Root type="single" value={data.salesman || ALL} onValueChange={pickSalesman}>
			<Select.Trigger id="kp-salesman" class="w-72">{current ? current.nama : 'Semua Salesman'}</Select.Trigger>
			<Select.Content>
				<Select.Item value={ALL} label="Semua Salesman" />
				{#each data.salesmen as x (x.id)}
					<Select.Item value={x.id} label={x.nama}>
						<span class="flex-1">{x.nama}</span>
						<span class="text-xs text-muted-foreground tabular-nums">{formatNumber(x.customers)}</span>
					</Select.Item>
				{/each}
			</Select.Content>
		</Select.Root>
	</div>
	{#if current}
		<p class="text-sm text-muted-foreground">{formatNumber(current.customers)} customer</p>
	{/if}
</section>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Kontak Person
		<span class="font-normal text-muted-foreground normal-case">
			— {current ? current.nama : 'semua salesman'} ({formatNumber(data.result.total)} baris)
		</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		{loadExportRows}
		searchPlaceholder="Cari salesman, customer, kontak, jabatan, email, phone..."
	>
		{#snippet row(item: KontakPersonRow)}
			<TableRow class="cursor-default">
				<TableCell class="font-medium whitespace-nowrap">{item.namaSalesman || item.salesmanId}</TableCell>
				<TableCell class="whitespace-nowrap">{item.customerId}</TableCell>
				<TableCell class="max-w-[320px] truncate" title={item.customerName}>{item.customerName}</TableCell>
				<TableCell class="max-w-[220px] truncate" title={item.kontakPerson}>{item.kontakPerson}</TableCell>
				<TableCell class="max-w-[180px] truncate" title={item.jabatan}>{item.jabatan}</TableCell>
				<TableCell class="max-w-[220px] truncate" title={item.email}>{item.email}</TableCell>
				<TableCell class="whitespace-nowrap">{item.phone}</TableCell>
			</TableRow>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		Customer milik tiap salesman (MasterList Customer - Salesman) dengan kontak person aktifnya. Customer tanpa kontak person tetap tampil satu baris.
	</p>
</div>
