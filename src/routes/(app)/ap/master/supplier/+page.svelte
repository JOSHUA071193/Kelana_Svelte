<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { toast } from '$lib/components/ui/sonner';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Eye from '@lucide/svelte/icons/eye';
	import { formatNumber } from '$lib/format';
	import type { ApSupplier } from '$lib/server/repositories/ap-supplier';

	let { data } = $props();

	const yesNo = [
		{ value: 'yes', label: 'Ya' },
		{ value: 'no', label: 'Tidak' }
	];

	/** mSupplier1 grid1, without its hidden tax/audit columns. */
	const columns: DataTableColumn[] = [
		{ key: 'accountNo', label: 'Kode Supplier#', sortable: true, filter: 'text', hideable: false },
		{ key: 'accountName', label: 'Nama Supplier', sortable: true, filter: 'text' },
		{ key: 'address', label: 'Alamat', sortable: true, filter: 'text' },
		{ key: 'city', label: 'Kota', sortable: true, filter: 'text', groupable: true },
		{ key: 'telp', label: 'Telp', sortable: true, filter: 'text' },
		{ key: 'fax', label: 'Fax', sortable: true, filter: 'text' },
		{ key: 'npwp', label: 'NPWP', sortable: true, filter: 'text' },
		{ key: 'aktif', label: 'Aktif ?', align: 'center', filter: 'select', filterOptions: yesNo }
	];

	let picked = $state<string | null>(null);
	let viewing = $state<ApSupplier | null>(null);
	let viewOpen = $state(false);
	let syncing = $state(false);

	function openView(item: ApSupplier) {
		picked = item.id;
		viewing = item;
		viewOpen = true;
	}
</script>

<svelte:head>
	<title>Daftar Supplier — KELANA ERP System</title>
</svelte:head>

<PageHeader title="Daftar Supplier">
	{#snippet actions()}
		<form
			method="POST"
			action="?/sync"
			use:enhance={() => {
				syncing = true;
				return async ({ result }) => {
					syncing = false;
					if (result.type === 'success') {
						const added = (result.data as { added?: number })?.added ?? 0;
						toast.success(added ? `Sinkronisasi selesai: ${formatNumber(added)} supplier baru ditambahkan.` : 'Sinkronisasi selesai.');
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<Button type="submit" variant="outline" disabled={syncing}>
				{#if syncing}<LoaderCircle class="animate-spin" />{:else}<RefreshCw />{/if}
				Sinchronisasi Data
			</Button>
		</form>
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

{#if data.unsynced > 0}
	<div class="mt-4 rounded-md border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm">
		{formatNumber(data.unsynced)} supplier di Purchase › Supplier belum ada di daftar ini. Klik <strong>Sinchronisasi Data</strong> untuk menambahkannya.
	</div>
{/if}

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Daftar Supplier <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari kode, nama, alamat, kota, telp, NPWP..."
	>
		{#snippet row(item: ApSupplier)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow
							{...props}
							onclick={() => (picked = item.id)}
							ondblclick={() => openView(item)}
							data-state={picked === item.id ? 'selected' : undefined}
							class="cursor-default"
						>
							<TableCell class="font-medium">{item.accountNo}</TableCell>
							<TableCell>{item.accountName}</TableCell>
							<TableCell class="max-w-[320px] truncate" title={item.address}>{item.address}</TableCell>
							<TableCell>{item.city}</TableCell>
							<TableCell>{item.telp}</TableCell>
							<TableCell>{item.fax}</TableCell>
							<TableCell>{item.npwp}</TableCell>
							<TableCell class="text-center"><Checkbox checked={item.aktif} disabled aria-label="Aktif" /></TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openView(item)}><Eye /> View</ContextMenu.Item>
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		Daftar ini hanya untuk dilihat, seperti di COT. Ubah datanya di
		<a href="/purchase/master/supplier" class="underline">Purchase › Master › Supplier</a>, lalu klik
		<strong>Sinchronisasi Data</strong>. Klik kanan (atau klik dua kali) baris → View.
	</p>
</div>

{#snippet field(label: string, value: string, wide = false)}
	<div class={['grid min-w-0 gap-1', wide && 'sm:col-span-2']}>
		<div class="text-xs text-muted-foreground">{label}</div>
		<div class="rounded-md border bg-muted px-3 py-2 text-sm break-words">{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open={viewOpen}>
	<Dialog.Content class="grid-cols-1 sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title>Supplier {viewing?.accountNo}</Dialog.Title>
			<Dialog.Description>{viewing?.accountName}</Dialog.Description>
		</Dialog.Header>
		{#if viewing}
			<section class="grid gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">General</h3>
				<div class="grid gap-3 sm:grid-cols-2">
					{@render field('Kode Supplier#', viewing.accountNo)}
					{@render field('Nama Supplier', viewing.accountName)}
					{@render field('Alamat', viewing.address, true)}
					{@render field('Kota', viewing.city)}
					{@render field('Telp', viewing.telp)}
					{@render field('Fax', viewing.fax)}
				</div>
			</section>
			<section class="grid gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Tax</h3>
				<div class="grid gap-3 sm:grid-cols-2">
					{@render field('NPWP', viewing.npwp)}
					{@render field('Aktif ?', viewing.aktif ? 'Ya' : 'Tidak')}
					{@render field('Alamat', viewing.addressTax, true)}
					{@render field('Kota', viewing.cityTax)}
				</div>
			</section>
		{/if}
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (viewOpen = false)}>Tutup</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
