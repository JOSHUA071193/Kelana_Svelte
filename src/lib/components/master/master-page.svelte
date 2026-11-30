<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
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
	import Trash from '@lucide/svelte/icons/trash-2';
	import Ban from '@lucide/svelte/icons/ban';
	import MasterFormDialog from './master-form-dialog.svelte';
	import type { MasterRow, MasterTabMeta } from '$lib/master/types';
	import type { PaginatedResult } from '$lib/types';

	/** Generic grid + form for a simple master — see $lib/server/master/defs.ts. */
	let {
		data
	}: {
		data: {
			title: string;
			tabs: { id: string; title: string }[];
			tab: MasterTabMeta;
			memberId: number;
			result: PaginatedResult<MasterRow>;
		};
	} = $props();

	const gridFields = $derived(data.tab.fields.filter((f) => f.grid !== false));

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

	function openCreate() {
		editing = null;
		formOpen = true;
	}
	function openEdit(item: MasterRow) {
		editing = item;
		formOpen = true;
	}
	function askRemove(item: MasterRow) {
		removing = item;
		confirmOpen = true;
	}

	const tabParam = $derived(pageState.url.searchParams.get('tab'));
	const removeAction = $derived(`?/remove${tabParam ? `&tab=${tabParam}` : ''}`);
	const label = (f: MasterTabMeta['fields'][number], v: unknown) =>
		f.type === 'select' ? (f.options?.find((o) => o.value === v)?.label ?? String(v ?? '')) : String(v ?? '');
	const keyField = $derived(data.tab.fields.find((f) => f.isKey));
	const nameOf = (item: MasterRow) => {
		const nama = data.tab.fields.find((f) => f.name === 'nama');
		return [keyField && keyField.grid !== false ? item[keyField.name] : null, nama ? item.nama : null].filter(Boolean).join(' — ');
	};
</script>

<svelte:head>
	<title>{data.title} — KELANA ERP System</title>
</svelte:head>

<PageHeader title={data.title}>
	{#snippet actions()}
		<Button onclick={openCreate}>
			<Plus />
			Tambah
		</Button>
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun (<code>aspnet_Users.MemberID</code> kosong), jadi tidak ada data
		yang tampil. Hubungi Administrator.
	</div>
{/if}

{#if data.tabs.length > 1}
	<nav class="mt-4 flex gap-1 border-b">
		{#each data.tabs as t (t.id)}
			<a
				href={`?tab=${t.id}`}
				data-sveltekit-noscroll
				class={[
					'-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
					t.id === data.tab.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
				]}
			>
				{t.title}
			</a>
		{/each}
	</nav>
{/if}

<div class="mt-4">
	{#key data.tab.id}
		<DataTable
			{columns}
			rows={data.result.rows}
			page={data.result.page}
			pageSize={data.result.pageSize}
			total={data.result.total}
			totalPages={data.result.totalPages}
			searchPlaceholder={`Cari ${data.tab.title.toLowerCase()}...`}
		>
			{#snippet row(item: MasterRow)}
				<ContextMenu.Root>
					<ContextMenu.Trigger>
						{#snippet child({ props })}
							<TableRow {...props} ondblclick={() => openEdit(item)} class="cursor-default">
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
						<ContextMenu.Item onSelect={() => openEdit(item)}>
							<Pencil />
							Edit
						</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => askRemove(item)} class="text-destructive">
							{#if data.tab.softDelete}<Ban />Nonaktifkan{:else}<Trash />Hapus{/if}
						</ContextMenu.Item>
					</ContextMenu.Content>
				</ContextMenu.Root>
			{/snippet}
		</DataTable>
	{/key}
</div>

<MasterFormDialog bind:open={formOpen} tab={data.tab} item={editing} />

<form
	bind:this={removeForm}
	method="POST"
	action={removeAction}
	class="hidden"
	use:enhance={() => {
		removeLoading = true;
		return async ({ result }) => {
			removeLoading = false;
			confirmOpen = false;
			if (result.type === 'success') {
				toast.success(data.tab.softDelete ? 'Data dinonaktifkan.' : 'Data dihapus.');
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
	title={data.tab.softDelete ? 'Nonaktifkan data?' : 'Hapus data?'}
	description={removing
		? `${nameOf(removing)} akan ${data.tab.softDelete ? 'dinonaktifkan (bisa diaktifkan lagi lewat Edit).' : 'dihapus permanen.'}`
		: ''}
	confirmLabel={data.tab.softDelete ? 'Nonaktifkan' : 'Hapus'}
	cancelLabel="Batal"
	loading={removeLoading}
	onConfirm={() => removeForm?.requestSubmit()}
/>
