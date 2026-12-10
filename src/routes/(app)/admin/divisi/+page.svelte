<script lang="ts">
	import { page } from '$app/state';
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import { toast } from '$lib/components/ui/sonner';
	import DivisiFormDialog from './divisi-form-dialog.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import MoreHorizontal from '@lucide/svelte/icons/more-horizontal';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import type { Division } from '$lib/types';

	import { distinctLoader, exportLoader } from '$lib/table-filter';

	let { data } = $props();

	/** Checklist values from the whole list, not just the page on screen. */
	const loadColumnOptions = distinctLoader('/admin/divisi/distinct', () => page.url.search);
	const loadExportRows = exportLoader<Division>('/admin/divisi/export', () => page.url.search);

	const columns: DataTableColumn[] = [
		{ key: 'code', label: 'Kode', sortable: true, filter: 'text', hideable: false },
		{ key: 'name', label: 'Nama Divisi', sortable: true, filter: 'text' },
		{ key: 'menuCount', label: 'Akses Modul & Sub Modul', sortable: true },
		{
			key: 'status',
			label: 'Status',
			sortable: true,
			filter: 'select',
			filterOptions: [
				{ value: 'active', label: 'Active' },
				{ value: 'inactive', label: 'Inactive' }
			]
		},
		{ key: 'actions', label: '' }
	];

	// Add is a dialog here; editing and access live on the Divisi's own page — same as Manajemen User.
	let formOpen = $state(false);

	let deleteOpen = $state(false);
	let deletingDivision = $state<Division | null>(null);
	let deleteLoading = $state(false);
	let deleteForm: HTMLFormElement | undefined = $state();

	function openCreate() {
		formOpen = true;
	}

	function openDetail(division: Division) {
		goto(`/admin/divisi/${division.id}`);
	}

	function openDelete(division: Division) {
		deletingDivision = division;
		deleteOpen = true;
	}
</script>

<svelte:head>
	<title>Divisi — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Divisi" />

<DataTable
	{columns}
	rows={data.result.rows}
	page={data.result.page}
	pageSize={data.result.pageSize}
	total={data.result.total}
	totalPages={data.result.totalPages}
	searchPlaceholder="Cari kode, nama divisi..."
	{loadColumnOptions}
	{loadExportRows}
>
	{#snippet toolbarStart()}
		<Button size="sm" class="h-8" onclick={openCreate}>
			<Plus />
			Add Divisi
		</Button>
	{/snippet}
	{#snippet row(division: Division)}
		<ContextMenu.Root>
			<ContextMenu.Trigger>
				{#snippet child({ props })}
					<TableRow {...props} ondblclick={() => openDetail(division)} class="cursor-default">
						<TableCell class="font-medium">{division.code}</TableCell>
						<TableCell class="max-w-[260px] truncate">{division.name}</TableCell>
						<TableCell class="tabular-nums">
							{#if division.menuCount}
								{division.menuCount} sub modul
							{:else}
								<span class="text-xs text-muted-foreground">Belum diatur</span>
							{/if}
						</TableCell>
						<TableCell>
							<Badge variant={division.status === 'active' ? 'success' : 'secondary'}>
								{division.status === 'active' ? 'Active' : 'Inactive'}
							</Badge>
						</TableCell>
						<TableCell>
							<DropdownMenu.Root>
								<DropdownMenu.Trigger>
									{#snippet child({ props: triggerProps })}
										<Button {...triggerProps} variant="ghost" size="icon" class="size-8">
											<MoreHorizontal class="size-4" />
										</Button>
									{/snippet}
								</DropdownMenu.Trigger>
								<DropdownMenu.Content align="end">
									<DropdownMenu.Item onSelect={() => openDetail(division)}>
										<Pencil />
										Edit &amp; Akses
									</DropdownMenu.Item>
									<DropdownMenu.Item variant="destructive" onSelect={() => openDelete(division)}>
										<Trash2 />
										Delete
									</DropdownMenu.Item>
								</DropdownMenu.Content>
							</DropdownMenu.Root>
						</TableCell>
					</TableRow>
				{/snippet}
			</ContextMenu.Trigger>
			<ContextMenu.Content>
				<ContextMenu.Item onSelect={() => openDetail(division)}>
					<Pencil />
					Edit &amp; Akses
				</ContextMenu.Item>
				<ContextMenu.Item variant="destructive" onSelect={() => openDelete(division)}>
					<Trash2 />
					Delete
				</ContextMenu.Item>
			</ContextMenu.Content>
		</ContextMenu.Root>
	{/snippet}
</DataTable>
<p class="mt-2 text-xs text-muted-foreground">Klik kanan → Edit &amp; Akses / Delete, atau klik dua kali untuk Edit &amp; Akses.</p>

<!-- Add only: like Add User, the new row shows on the list; open it to set its access. -->
<DivisiFormDialog bind:open={formOpen} />

<form
	bind:this={deleteForm}
	method="POST"
	action="?/delete"
	class="hidden"
	use:enhance={() => {
		deleteLoading = true;
		return async ({ result, update }) => {
			deleteLoading = false;
			if (result.type === 'success') {
				toast.success('Divisi berhasil dihapus.');
				deleteOpen = false;
				await invalidateAll();
			} else {
				toast.error('Gagal menghapus divisi.');
			}
			await update({ reset: false });
		};
	}}
>
	<input type="hidden" name="id" value={deletingDivision?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={deleteOpen}
	title="Hapus divisi?"
	description={`Divisi "${deletingDivision?.name ?? ''}" akan dihapus permanen dari master data.`}
	loading={deleteLoading}
	onConfirm={() => deleteForm?.requestSubmit()}
/>
