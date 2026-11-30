<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Ban from '@lucide/svelte/icons/ban';
	import { formatDate, formatNumber } from '$lib/format';
	import CustomerFormDialog from './customer-form-dialog.svelte';
	import type { Customer } from '$lib/types/customer';
	import type { CustomerPageData } from '$lib/server/customer-route';

	let { data }: { data: CustomerPageData } = $props();

	const yesNo = [
		{ value: 'yes', label: 'Ya' },
		{ value: 'no', label: 'Tidak' }
	];
	const flag = (key: string, label: string): DataTableColumn => ({ key, label, align: 'center', filter: 'select', filterOptions: yesNo });

	/** The old grid (mCustomerSales1 grid1), in its order. */
	const columns: DataTableColumn[] = [
		{ key: 'id', label: 'Customer ID', sortable: true, filter: 'text', hideable: false },
		{ key: 'namaCustGroup', label: 'Cust Group', sortable: true, filter: 'text', groupable: true },
		{ key: 'customerName', label: 'Nama Customer', sortable: true, filter: 'text' },
		{ key: 'namaSalesman', label: 'Salesman', sortable: true, filter: 'text', groupable: true },
		{ key: 'kota', label: 'Kota / Kabupaten', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaTipeHarga', label: 'Tipe Harga', sortable: true, filter: 'text', groupable: true },
		{ key: 'npwp', label: 'NPWP', sortable: true, filter: 'text' },
		flag('statusBlok', 'Blok'),
		flag('kontrolDueDate', 'Kontrol Due Date'),
		flag('kontrolKreditLimit', 'Kontrol Kredit Limit'),
		flag('aktif', 'Aktif')
	];

	let formOpen = $state(false);
	let editing = $state<Customer | null>(null);
	let removing = $state<Customer | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();

	const selectedId = $derived(pageState.url.searchParams.get('cust'));

	/** Picking a row loads its details under the grid, like the old page's child grids. */
	function select(item: Customer) {
		const url = new URL(pageState.url);
		url.searchParams.set('cust', item.id);
		goto(url, { keepFocus: true, noScroll: true, replaceState: true });
	}
	function openEdit(item: Customer) {
		editing = item;
		formOpen = true;
	}
	let detailTab = $state<'kontak' | 'limit' | 'log'>('kontak');
</script>

<svelte:head>
	<title>Customer — KELANA ERP System</title>
</svelte:head>

<PageHeader title="Customer">
	{#snippet actions()}
		<Button
			onclick={() => {
				editing = null;
				formOpen = true;
			}}
		>
			<Plus />
			Tambah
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
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Daftar Customer <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		pageSizes={[15, 30, 50, 100]}
		searchPlaceholder="Cari ID, nama, kota, group, salesman, NPWP, telepon..."
	>
		{#snippet row(item: Customer)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow
							{...props}
							onclick={() => select(item)}
							ondblclick={() => openEdit(item)}
							data-state={selectedId === item.id ? 'selected' : undefined}
							class="cursor-default"
						>
							<TableCell class="font-medium">{item.id}</TableCell>
							<TableCell>{item.namaCustGroup}</TableCell>
							<TableCell class="max-w-[320px] truncate" title={item.customerName}>{item.customerName}</TableCell>
							<TableCell>{item.namaSalesman}</TableCell>
							<TableCell>{item.kota}</TableCell>
							<TableCell>{item.namaTipeHarga}</TableCell>
							<TableCell class="tabular-nums">{item.npwp}</TableCell>
							{#each [item.statusBlok, item.kontrolDueDate, item.kontrolKreditLimit, item.aktif] as on, i (i)}
								<TableCell class="text-center"><Checkbox checked={on} disabled /></TableCell>
							{/each}
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openEdit(item)}>
						<Pencil />
						Edit
					</ContextMenu.Item>
					{#if item.aktif}
						<ContextMenu.Item
							class="text-destructive"
							onSelect={() => {
								removing = item;
								confirmOpen = true;
							}}
						>
							<Ban />
							Nonaktifkan
						</ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
</div>

<section class="mt-6">
	{#if data.detail}
		{@const d = data.detail}
		<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
			{d.customerId} — {d.customerName}
		</h2>
		<nav class="flex gap-1 border-b">
			{#each [['kontak', `Kontak Person (${d.kontak.length})`], ['limit', `Kredit Limit per Prinsipal (${d.kreditLimit.length})`], ['log', `Log Customer (${d.log.length})`]] as [key, label] (key)}
				<button
					type="button"
					onclick={() => (detailTab = key as typeof detailTab)}
					class={[
						'-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
						detailTab === key ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
					]}
				>
					{label}
				</button>
			{/each}
		</nav>
		<div class="overflow-x-auto">
			<table class="w-full text-sm">
				{#if detailTab === 'kontak'}
					<thead><tr class="border-b text-left text-muted-foreground">
						<th class="px-3 py-2 font-medium">Kontak Person</th><th class="px-3 py-2 font-medium">No. Telp</th>
						<th class="px-3 py-2 font-medium">Jabatan</th><th class="px-3 py-2 font-medium">Email</th>
						<th class="px-3 py-2 text-center font-medium">Aktif</th>
					</tr></thead>
					<tbody>
						{#each d.kontak as k (k.id)}
							<tr class="border-b last:border-0"><td class="px-3 py-2">{k.kontakPerson}</td><td class="px-3 py-2">{k.phone}</td>
								<td class="px-3 py-2">{k.jabatan}</td><td class="px-3 py-2">{k.email}</td>
								<td class="px-3 py-2 text-center"><Checkbox checked={k.aktif} disabled /></td></tr>
						{:else}
							<tr><td colspan="5" class="px-3 py-6 text-center text-muted-foreground">Belum ada kontak person.</td></tr>
						{/each}
					</tbody>
				{:else if detailTab === 'limit'}
					<thead><tr class="border-b text-left text-muted-foreground">
						<th class="px-3 py-2 font-medium">Prinsipal</th><th class="px-3 py-2 font-medium">Nama Prinsipal</th>
						<th class="px-3 py-2 text-right font-medium">Kredit Limit</th>
					</tr></thead>
					<tbody>
						{#each d.kreditLimit as l (l.id)}
							<tr class="border-b last:border-0"><td class="px-3 py-2">{l.prinsipalId}</td><td class="px-3 py-2">{l.namaPrinsipal}</td>
								<td class="px-3 py-2 text-right tabular-nums">{formatNumber(l.kreditLimit)}</td></tr>
						{:else}
							<tr><td colspan="3" class="px-3 py-6 text-center text-muted-foreground">Belum ada kredit limit.</td></tr>
						{/each}
					</tbody>
				{:else}
					<thead><tr class="border-b text-left text-muted-foreground">
						<th class="px-3 py-2 font-medium">Log</th><th class="px-3 py-2 font-medium">User Input</th>
						<th class="px-3 py-2 font-medium">Tgl Input</th><th class="px-3 py-2 font-medium">User Edit</th><th class="px-3 py-2 font-medium">Tgl Edit</th>
					</tr></thead>
					<tbody>
						{#each d.log as g (g.id)}
							<tr class="border-b align-top last:border-0"><td class="px-3 py-2 whitespace-pre-line">{g.keterangan}</td><td class="px-3 py-2">{g.userCreate}</td>
								<td class="px-3 py-2 whitespace-nowrap">{g.dateCreate ? formatDate(g.dateCreate) : '-'}</td><td class="px-3 py-2">{g.userEdit}</td>
								<td class="px-3 py-2 whitespace-nowrap">{g.dateEdit ? formatDate(g.dateEdit) : '-'}</td></tr>
						{:else}
							<tr><td colspan="5" class="px-3 py-6 text-center text-muted-foreground">Belum ada log.</td></tr>
						{/each}
					</tbody>
				{/if}
			</table>
		</div>
	{:else}
		<p class="rounded-md border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
			Klik satu customer untuk melihat Kontak Person, Kredit Limit per Prinsipal dan Log-nya.
		</p>
	{/if}
</section>

<CustomerFormDialog bind:open={formOpen} item={editing} lookups={data.lookups} />

<form
	bind:this={removeForm}
	method="POST"
	action="?/remove"
	class="hidden"
	use:enhance={() => {
		removeLoading = true;
		return async ({ result }) => {
			removeLoading = false;
			confirmOpen = false;
			if (result.type === 'success') {
				toast.success('Customer dinonaktifkan.');
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="id" value={removing?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title="Nonaktifkan customer?"
	description={removing
		? `${removing.id} — ${removing.customerName} akan dinonaktifkan. Customer dipakai di SO, SJ dan piutang, jadi tidak dihapus; aktifkan lagi lewat Edit.`
		: ''}
	confirmLabel="Nonaktifkan"
	cancelLabel="Batal"
	loading={removeLoading}
	onConfirm={() => removeForm?.requestSubmit()}
/>
