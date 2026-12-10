<script lang="ts">
	import { onMount } from 'svelte';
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
	import Eye from '@lucide/svelte/icons/eye';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import * as Dialog from '$lib/components/ui/dialog';
	import { formatNumber } from '$lib/format';
	import CustomerFormDialog from './customer-form-dialog.svelte';
	import CustomerDetail from './customer-detail.svelte';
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

	/** The highlighted row; the one being viewed stays highlighted too. */
	let picked = $state<string | null>(null);

	/*
	 * "View": the customer's Kontak Person / Kredit Limit / Log in a popup. `?cust=` makes the
	 * server load them (and keeps them fresh after each save); closing drops it again.
	 */
	// Opens only from the row menu; a leftover `?cust=` (reload, back button) is dropped on arrival.
	let viewOpen = $state(false);
	onMount(() => {
		if (pageState.url.searchParams.has('cust')) setCust(null);
	});
	let viewLoading = $state(false);

	function setCust(id: string | null) {
		const url = new URL(pageState.url);
		if (id) url.searchParams.set('cust', id);
		else url.searchParams.delete('cust');
		return goto(url, { keepFocus: true, noScroll: true, replaceState: true });
	}
	async function openView(item: Customer) {
		picked = item.id;
		viewOpen = true;
		if (data.detail?.customerId === item.id) return;
		viewLoading = true;
		await setCust(item.id);
		viewLoading = false;
	}
	function onViewChange(open: boolean) {
		if (!open && pageState.url.searchParams.has('cust')) setCust(null);
	}
	function openEdit(item: Customer) {
		editing = item;
		picked = item.id;
		formOpen = true;
	}
</script>

<svelte:head>
	<title>Customer — Jaya Kelana ERP System</title>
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
							onclick={() => (picked = item.id)}
							ondblclick={() => openEdit(item)}
							data-state={picked === item.id ? 'selected' : undefined}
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
					<ContextMenu.Item onSelect={() => openView(item)}>
						<Eye />
						View
					</ContextMenu.Item>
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

<p class="mt-2 text-xs text-muted-foreground">
	Klik kanan customer → <strong>View</strong> untuk Kontak Person, Kredit Limit per Prinsipal, Log, Berkas - Call dan Pindah Salesman; → Edit / Nonaktifkan.
	Klik dua kali untuk Edit.
</p>

<Dialog.Root bind:open={viewOpen} onOpenChange={onViewChange}>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
		<Dialog.Header>
			<Dialog.Title>View Customer</Dialog.Title>
			<Dialog.Description>Kontak Person, Kredit Limit per Prinsipal, Log Customer dan Berkas - Call.</Dialog.Description>
		</Dialog.Header>
		{#if data.detail && !viewLoading}
			<CustomerDetail detail={data.detail} salesmen={data.salesmen} canDeleteLog={data.canDeleteLog} />
		{:else if viewLoading}
			<div class="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
				<LoaderCircle class="size-4 animate-spin" /> Memuat…
			</div>
		{:else}
			<p class="py-10 text-center text-sm text-muted-foreground">Customer tidak ditemukan.</p>
		{/if}
	</Dialog.Content>
</Dialog.Root>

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
