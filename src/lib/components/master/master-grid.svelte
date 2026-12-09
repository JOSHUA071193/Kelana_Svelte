<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Ban from '@lucide/svelte/icons/ban';
	import { formatNumber } from '$lib/format';
	import MasterFormDialog from './master-form-dialog.svelte';
	import type { MasterRow, MasterTabMeta } from '$lib/master/types';
	import type { PaginatedResult } from '$lib/types';

	/** One table of a simple master: heading with count, Tambah, grid, form and delete. */
	let { tab, prefix, result }: { tab: MasterTabMeta; prefix: string; result: PaginatedResult<MasterRow> } = $props();

	const gridFields = $derived(tab.fields.filter((f) => f.grid !== false));

	const columns = $derived<DataTableColumn[]>(
		gridFields.map((f) =>
			f.type === 'bool'
				? {
						key: f.name,
						label: f.label,
						align: 'center',
						filter: 'select',
						filterOptions: [
							{ value: 'yes', label: 'Ya' },
							{ value: 'no', label: 'Tidak' }
						]
					}
				: f.type === 'select'
					? { key: f.name, label: f.label, sortable: true, filter: 'select', filterOptions: f.options, groupable: true }
					: { key: f.name, label: f.label, sortable: true, filter: 'text', hideable: !f.isKey }
		)
	);

	let formOpen = $state(false);
	let editing = $state<MasterRow | null>(null);
	let removing = $state<MasterRow | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();

	function openEdit(item: MasterRow) {
		editing = item;
		formOpen = true;
	}

	const label = (f: MasterTabMeta['fields'][number], v: unknown) =>
		f.type === 'select' ? (f.options?.find((o) => o.value === v)?.label ?? String(v ?? '')) : String(v ?? '');
	const keyField = $derived(tab.fields.find((f) => f.isKey));
	const nameOf = (item: MasterRow) => {
		const nama = tab.fields.find((f) => f.name === 'nama');
		return [keyField && keyField.grid !== false ? item[keyField.name] : null, nama ? item.nama : null].filter(Boolean).join(' — ');
	};
	/** A table with only its key (Group Barang) has nothing to edit. */
	const editable = $derived(tab.fields.some((f) => !f.isKey && f.form !== false));
</script>

<section class="min-w-0">
	<div class="mb-2 flex items-center justify-between gap-2">
		<h2 class="text-sm font-semibold tracking-wide uppercase">
			{tab.title} <span class="text-muted-foreground">({formatNumber(result.total)})</span>
		</h2>
		<Button
			size="sm"
			onclick={() => {
				editing = null;
				formOpen = true;
			}}
		>
			<Plus />
			Tambah
		</Button>
	</div>

	<DataTable
		{columns}
		rows={result.rows}
		page={result.page}
		pageSize={result.pageSize}
		total={result.total}
		totalPages={result.totalPages}
		paramPrefix={prefix}
		pageSizes={[15, 30, 50, 100]}
		searchPlaceholder={`Cari ${tab.title.toLowerCase()}...`}
	>
		{#snippet row(item: MasterRow)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => editable && openEdit(item)} class="cursor-default">
							{#each gridFields as f (f.name)}
								{#if f.type === 'bool'}
									<TableCell class="text-center">
										<Checkbox checked={item[f.name] === true} disabled aria-label={f.label} />
									</TableCell>
								{:else}
									<TableCell class={f.isKey ? 'font-medium' : ''}>{label(f, item[f.name])}</TableCell>
								{/if}
							{/each}
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					{#if editable}
						<ContextMenu.Item onSelect={() => openEdit(item)}>
							<Pencil />
							Edit
						</ContextMenu.Item>
					{/if}
					<ContextMenu.Item
						onSelect={() => {
							removing = item;
							confirmOpen = true;
						}}
						class="text-destructive"
					>
						{#if tab.softDelete}<Ban />Nonaktifkan{:else}<Trash />Hapus{/if}
					</ContextMenu.Item>
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		Klik kanan → {editable ? 'Edit / ' : ''}{tab.softDelete ? 'Nonaktifkan' : 'Hapus'}{editable ? ', atau klik dua kali untuk Edit' : ''}.
	</p>
</section>

<MasterFormDialog bind:open={formOpen} {tab} {prefix} item={editing} />

<form
	bind:this={removeForm}
	method="POST"
	action="?/remove"
	class="hidden"
	use:enhance={() => {
		removeLoading = true;
		return async ({ result: res }) => {
			removeLoading = false;
			confirmOpen = false;
			if (res.type === 'success') {
				toast.success(tab.softDelete ? 'Data dinonaktifkan.' : 'Data dihapus.');
				await invalidateAll();
			} else if (res.type === 'failure') {
				toast.error((res.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="tab" value={tab.id} />
	<input type="hidden" name="id" value={removing?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={tab.softDelete ? 'Nonaktifkan data?' : 'Hapus data?'}
	description={removing
		? `${nameOf(removing)} akan ${tab.softDelete ? 'dinonaktifkan (bisa diaktifkan lagi lewat Edit).' : 'dihapus permanen. Data yang masih dipakai di tempat lain akan ditolak.'}`
		: ''}
	confirmLabel={tab.softDelete ? 'Nonaktifkan' : 'Hapus'}
	cancelLabel="Batal"
	loading={removeLoading}
	onConfirm={() => removeForm?.requestSubmit()}
/>
