<script lang="ts">
	import { page } from '$app/state';
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import UserAvatar from '$lib/components/shared/user-avatar.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import { toast } from '$lib/components/ui/sonner';
	import UserFormDialog from './user-form-dialog.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import MoreHorizontal from '@lucide/svelte/icons/more-horizontal';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import type { User } from '$lib/types';

	import { distinctLoader, exportLoader } from '$lib/table-filter';

	let { data } = $props();

	/** Checklist values from the whole list, not just the page on screen. */
	const loadColumnOptions = distinctLoader('/admin/users/distinct', () => page.url.search);
	const loadExportRows = exportLoader<User>('/admin/users/export', () => page.url.search);

	const moduleLabels = new Map(data.modules.map((m) => [m.key, m.label]));
	const divisionLabels = new Map(data.divisions.map((d) => [d.id, d.name]));

	const columns: DataTableColumn[] = [
		{ key: 'name', label: 'User', sortable: true, filter: 'text', hideable: false },
		{
			key: 'divisionId',
			label: 'Divisi',
			sortable: true,
			filter: 'select',
			// Every division, inactive ones included — a user can still sit in one — plus users with none.
			filterOptions: [
				{ value: '', label: 'Tanpa Divisi' },
				...data.divisions.map((d) => ({ value: d.id, label: d.name }))
			],
			format: (v) => (v ? (divisionLabels.get(v as string) ?? String(v)) : 'Tanpa Divisi')
		},
		{
			key: 'moduleKeys',
			label: 'Modul',
			filter: 'select',
			filterOptions: data.modules.map((m) => ({ value: m.key, label: m.label })),
			format: (v) => (Array.isArray(v) ? v.map((k) => moduleLabels.get(k) ?? k).join(', ') : String(v ?? ''))
		},
		{
			key: 'isAdmin',
			label: 'Admin',
			align: 'center',
			sortable: true,
			filter: 'select',
			filterOptions: [
				{ value: 'true', label: 'Ya' },
				{ value: 'false', label: 'Tidak' }
			]
		},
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

	let formOpen = $state(false);
	let editingUser = $state<User | null>(null);

	let deleteOpen = $state(false);
	let deletingUser = $state<User | null>(null);
	let deleteLoading = $state(false);
	let deleteForm: HTMLFormElement | undefined = $state();

	let resetOpen = $state(false);
	let resettingUser = $state<User | null>(null);
	let resetLoading = $state(false);
	let resetForm: HTMLFormElement | undefined = $state();

	function openCreate() {
		editingUser = null;
		formOpen = true;
	}

	function openDetail(user: User) {
		goto(`/admin/users/${user.id}`);
	}

	function openDelete(user: User) {
		deletingUser = user;
		deleteOpen = true;
	}

	function openReset(user: User) {
		resettingUser = user;
		resetOpen = true;
	}
</script>

<svelte:head>
	<title>Manajemen User — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Manajemen User" />

<DataTable {columns} rows={data.result.rows} page={data.result.page} pageSize={data.result.pageSize} total={data.result.total} totalPages={data.result.totalPages} searchPlaceholder="Cari nama, username..." {loadColumnOptions} {loadExportRows}>
	{#snippet toolbarStart()}
		<Button size="sm" class="h-8" onclick={openCreate}>
			<Plus />
			Add User
		</Button>
	{/snippet}
	{#snippet row(user: User)}
		<ContextMenu.Root>
			<ContextMenu.Trigger>
				{#snippet child({ props })}
					<TableRow {...props} ondblclick={() => openDetail(user)} class="cursor-default">
						<TableCell>
							<div class="flex items-center gap-2">
								<UserAvatar
									name={user.name}
									avatarColor={user.avatarColor}
									avatarUrl={user.avatarUrl}
									class="size-8 text-xs"
								/>
								<div class="min-w-0">
									<p class="flex items-center gap-1 truncate font-medium">
										{user.name}
										{#if user.isAdmin}
											<ShieldCheck class="size-3.5 shrink-0 text-primary" />
										{/if}
									</p>
									<p class="truncate text-xs text-muted-foreground">{user.username}</p>
								</div>
							</div>
						</TableCell>
						<TableCell class="max-w-[180px] truncate">
							{#if user.divisionId && divisionLabels.has(user.divisionId)}
								{divisionLabels.get(user.divisionId)}
							{:else}
								<span class="text-xs text-muted-foreground">—</span>
							{/if}
						</TableCell>
						<TableCell class="max-w-[260px]">
							{#if user.isAdmin}
								<Badge variant="secondary">Semua modul</Badge>
							{:else if user.moduleKeys.length === 0}
								<span class="text-xs text-muted-foreground">Belum ada modul</span>
							{:else}
								<div class="flex flex-wrap gap-1">
									{#each user.moduleKeys.slice(0, 3) as key (key)}
										<Badge variant="outline">{moduleLabels.get(key) ?? key}</Badge>
									{/each}
									{#if user.moduleKeys.length > 3}
										<Badge variant="secondary">+{user.moduleKeys.length - 3}</Badge>
									{/if}
								</div>
							{/if}
						</TableCell>
						<TableCell class="text-center">
							<Checkbox checked={user.isAdmin} disabled aria-label="Admin: {user.isAdmin ? 'Ya' : 'Tidak'}" />
						</TableCell>
						<TableCell>
							<Badge variant={user.status === 'active' ? 'success' : 'secondary'}>
								{user.status === 'active' ? 'Active' : 'Inactive'}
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
									<DropdownMenu.Item onSelect={() => openDetail(user)}>
										<Pencil />
										Edit &amp; Akses
									</DropdownMenu.Item>
									<DropdownMenu.Item onSelect={() => openReset(user)}>
										<KeyRound />
										Reset Password
									</DropdownMenu.Item>
									<DropdownMenu.Item variant="destructive" onSelect={() => openDelete(user)}>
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
				<ContextMenu.Item onSelect={() => openDetail(user)}>
					<Pencil />
					Edit &amp; Akses
				</ContextMenu.Item>
				<ContextMenu.Item onSelect={() => openReset(user)}>
					<KeyRound />
					Reset Password
				</ContextMenu.Item>
				<ContextMenu.Item variant="destructive" onSelect={() => openDelete(user)}>
					<Trash2 />
					Delete
				</ContextMenu.Item>
			</ContextMenu.Content>
		</ContextMenu.Root>
	{/snippet}
</DataTable>
<p class="mt-2 text-xs text-muted-foreground">
	Klik kanan → Edit &amp; Akses / Reset Password / Delete, atau klik dua kali untuk Edit &amp; Akses.
</p>

<!--
	After creating a user we stay on the list (the dialog already calls
	invalidateAll(), so the new row shows up) instead of navigating straight to
	the detail page — one less immediate DB round trip. Open the row to set
	Modul / Sub Modul access when ready.
-->
<UserFormDialog bind:open={formOpen} user={editingUser} divisionOptions={data.divisionOptions} />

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
				toast.success('User berhasil dihapus.');
				deleteOpen = false;
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Gagal menghapus user.');
			}
			await update({ reset: false });
		};
	}}
>
	<input type="hidden" name="id" value={deletingUser?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={deleteOpen}
	title="Hapus user?"
	description={`User "${deletingUser?.name ?? ''}" akan dihapus permanen.`}
	loading={deleteLoading}
	onConfirm={() => deleteForm?.requestSubmit()}
/>

<form
	bind:this={resetForm}
	method="POST"
	action="?/resetPassword"
	class="hidden"
	use:enhance={() => {
		resetLoading = true;
		return async ({ result, update }) => {
			resetLoading = false;
			if (result.type === 'success') {
				toast.success(`Password "${resettingUser?.name ?? ''}" berhasil direset.`);
				resetOpen = false;
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Gagal mereset password.');
			}
			await update({ reset: false });
		};
	}}
>
	<input type="hidden" name="id" value={resettingUser?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={resetOpen}
	title="Reset password?"
	description={`Password "${resettingUser?.name ?? ''}" akan diatur ulang ke password default "${data.defaultResetPassword}". Sampaikan ke user agar segera menggantinya.`}
	confirmLabel="Reset Password"
	loading={resetLoading}
	onConfirm={() => resetForm?.requestSubmit()}
/>
