<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Ban from '@lucide/svelte/icons/ban';
	import { formatNumber } from '$lib/format';
	import SupplierFormDialog from '$lib/components/supplier/supplier-form-dialog.svelte';
	import { TIPE_PEMBAYARAN, type Supplier } from '$lib/types/supplier';

	let { data } = $props();

	const yesNo = [
		{ value: 'yes', label: 'Ya' },
		{ value: 'no', label: 'Tidak' }
	];

	/** The old grid (mSupplierPurchase1 grid1), without its hidden Fax, NPWP and Status Ekspedisi. */
	const columns: DataTableColumn[] = [
		{ key: 'id', label: 'Supplier#', sortable: true, filter: 'text', hideable: false },
		{ key: 'namaSupplier', label: 'Nama Supplier', sortable: true, filter: 'text' },
		{ key: 'telpon', label: 'Telpon', sortable: true, filter: 'text' },
		{ key: 'namaPimpinan', label: 'Nama PIC', sortable: true, filter: 'text' },
		{ key: 'namaPrinsipal', label: 'Untuk Prinsipal', sortable: true, filter: 'text', groupable: true },
		{
			key: 'paymentTipe',
			label: 'Tipe Pembayaran',
			sortable: true,
			filter: 'select',
			filterOptions: TIPE_PEMBAYARAN.map((o) => ({ value: o.label, label: o.label })),
			groupable: true,
			format: (v) => TIPE_PEMBAYARAN.find((o) => o.value === v)?.label ?? String(v ?? '')
		},
		{ key: 'currId', label: 'Mata Uang', sortable: true, filter: 'text', groupable: true },
		{ key: 'topHari', label: 'Umur Tagihan', sortable: true, filter: 'text', type: 'number', align: 'right' },
		{ key: 'aktif', label: 'Status Aktif', align: 'center', filter: 'select', filterOptions: yesNo }
	];

	let picked = $state<string | null>(null);
	let formOpen = $state(false);
	let editing = $state<Supplier | null>(null);
	let removing = $state<Supplier | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();

	function openEdit(item: Supplier) {
		picked = item.id;
		editing = item;
		formOpen = true;
	}
</script>

<svelte:head>
	<title>Supplier — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Supplier">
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
		Daftar Supplier <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[15, 30, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari supplier#, nama, telpon, PIC, prinsipal, alamat..."
	>
		{#snippet row(item: Supplier)}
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
							<TableCell>{item.namaSupplier}</TableCell>
							<TableCell>{item.telpon}</TableCell>
							<TableCell>{item.namaPimpinan}</TableCell>
							<TableCell>{item.namaPrinsipal}</TableCell>
							<TableCell>{TIPE_PEMBAYARAN.find((o) => o.value === item.paymentTipe)?.label ?? item.paymentTipe}</TableCell>
							<TableCell>{item.currId}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.topHari)}</TableCell>
							<TableCell class="text-center"><Checkbox checked={item.aktif} disabled aria-label="Status Aktif" /></TableCell>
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
								picked = item.id;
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
	<p class="mt-2 text-xs text-muted-foreground">Klik kanan baris → Edit / Nonaktifkan, atau klik dua kali untuk Edit.</p>
</div>

<SupplierFormDialog bind:open={formOpen} item={editing} lookups={data.lookups} />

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
				toast.success('Supplier dinonaktifkan.');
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
	title="Nonaktifkan supplier?"
	description={removing
		? `${removing.id} — ${removing.namaSupplier} akan dinonaktifkan. Supplier ini dipakai di barang, PO, stok dan hutang, jadi tidak dihapus; aktifkan lagi lewat Edit.`
		: ''}
	confirmLabel="Nonaktifkan"
	cancelLabel="Batal"
	loading={removeLoading}
	onConfirm={() => removeForm?.requestSubmit()}
/>
