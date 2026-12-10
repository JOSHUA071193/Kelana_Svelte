<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import PageHeader from '$lib/components/shared/page-header.svelte';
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
	import { formatNumber } from '$lib/format';
	import BarangFormDialog from './barang-form-dialog.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import type { Barang } from '$lib/types/barang';
	import type { BarangPageData } from '$lib/server/barang-route';

	let { data }: { data: BarangPageData } = $props();

	const yesNo = [
		{ value: 'yes', label: 'Ya' },
		{ value: 'no', label: 'Tidak' }
	];

	/** The old grids: mBarang1 (purchase), mBarang1_Sales, mBarang1_Inventory. */
	const columns = $derived.by<DataTableColumn[]>(() => {
		const cols: DataTableColumn[] = [
			{ key: 'namaPrinsipal', label: 'Nama Prinsipal', sortable: true, filter: 'text', groupable: true },
			{ key: 'produkId', label: 'Produk ID', sortable: true, filter: 'text', hideable: false },
			{ key: 'namaProduk', label: 'Nama Produk', sortable: true, filter: 'text' }
		];
		if (data.variant === 'purchase') {
			cols.push(
				{ key: 'hargaBeli', label: 'Harga Beli', sortable: true, filter: 'text', type: 'number', align: 'right' },
				{ key: 'currId', label: 'Mata Uang', sortable: true, filter: 'text', groupable: true }
			);
		}
		if (data.variant !== 'inventory') {
			cols.push({ key: 'hargaJualPpn', label: 'Harga Jual PPN', sortable: true, filter: 'text', type: 'number', align: 'right' });
		}
		cols.push(
			{ key: 'produkGroup', label: 'Produk Group', sortable: true, filter: 'text', groupable: true },
			{ key: 'aktif', label: 'Aktif', align: 'center', filter: 'select', filterOptions: yesNo }
		);
		return cols;
	});

	let formOpen = $state(false);
	let editing = $state<Barang | null>(null);
	let removing = $state<Barang | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();

	const canCreate = $derived(data.variant !== 'inventory');

	function openEdit(item: Barang) {
		editing = item;
		formOpen = true;
	}
</script>

<svelte:head>
	<title>{data.title} — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Barang">
	{#snippet actions()}
		{#if canCreate}
			<Button
				onclick={() => {
					editing = null;
					formOpen = true;
				}}
			>
				<Plus />
				Tambah
			</Button>
		{/if}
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
		Master Barang <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[15, 30, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari produk ID, nama, prinsipal, group, barcode..."
	>
		{#snippet row(item: Barang)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => openEdit(item)} class="cursor-default">
							<TableCell>{item.namaPrinsipal}</TableCell>
							<TableCell class="font-medium">{item.produkId}</TableCell>
							<TableCell>{item.namaProduk}</TableCell>
							{#if data.variant === 'purchase'}
								<TableCell class="text-right tabular-nums">{formatNumber(item.hargaBeli ?? 0)}</TableCell>
								<TableCell>{item.currId}</TableCell>
							{/if}
							{#if data.variant !== 'inventory'}
								<TableCell class="text-right tabular-nums">{formatNumber(item.hargaJualPpn)}</TableCell>
							{/if}
							<TableCell>{item.produkGroup}</TableCell>
							<TableCell class="text-center"><Checkbox checked={item.aktif} disabled aria-label="Aktif" /></TableCell>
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
	<p class="mt-2 text-xs text-muted-foreground">
		Klik kanan → Edit / Nonaktifkan, atau klik dua kali untuk Edit.
	</p>
</div>

<BarangFormDialog bind:open={formOpen} item={editing} variant={data.variant} lookups={data.lookups} ppnRate={data.ppnRate} />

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
				toast.success('Barang dinonaktifkan.');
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
	title="Nonaktifkan barang?"
	description={removing
		? `${removing.produkId} — ${removing.namaProduk} akan dinonaktifkan. Barang ini sudah/bisa dipakai di SO, SJ, PO dan stok, jadi tidak dihapus; aktifkan lagi lewat Edit.`
		: ''}
	confirmLabel="Nonaktifkan"
	cancelLabel="Batal"
	loading={removeLoading}
	onConfirm={() => removeForm?.requestSubmit()}
/>
