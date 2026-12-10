<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '$lib/components/ui/table';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import { Label } from '$lib/components/ui/label';
	import * as Tabs from '$lib/components/ui/tabs';
	import * as Select from '$lib/components/ui/select';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import { toast } from '$lib/components/ui/sonner';
	import { resolveIcon } from '$lib/config/icons';
	import { MENU_GROUP_LABEL, MENU_GROUP_ORDER } from '$lib/types';
	import ModuleFormDialog from './module-form-dialog.svelte';
	import MenuItemFormDialog from './menu-item-form-dialog.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import MoreHorizontal from '@lucide/svelte/icons/more-horizontal';
	import GripVertical from '@lucide/svelte/icons/grip-vertical';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { cn } from '$lib/utils';
	import type { MenuGroupLevel, MenuItemRecord, ModuleRecord } from '$lib/types';

	let { data } = $props();

	let refreshing = $state(false);
	async function refreshData() {
		refreshing = true;
		try {
			await invalidateAll();
		} finally {
			refreshing = false;
		}
	}

	// --- Modul tab ---
	let moduleFormOpen = $state(false);
	let editingModule = $state<ModuleRecord | null>(null);
	let deleteModuleOpen = $state(false);
	let deletingModule = $state<ModuleRecord | null>(null);
	let deleteModuleLoading = $state(false);
	let deleteModuleForm: HTMLFormElement | undefined = $state();

	function openCreateModule() {
		editingModule = null;
		moduleFormOpen = true;
	}
	function openEditModule(module: ModuleRecord) {
		editingModule = module;
		moduleFormOpen = true;
	}
	function openDeleteModule(module: ModuleRecord) {
		deletingModule = module;
		deleteModuleOpen = true;
	}

	// Drag-and-drop reordering of the Modul list.
	let orderedModules = $state<ModuleRecord[]>([]);
	$effect(() => {
		orderedModules = [...data.modules];
	});

	let draggingId = $state<string | null>(null);
	let dragOverId = $state<string | null>(null);

	function onModuleDragStart(id: string) {
		draggingId = id;
	}

	function onModuleDragOver(overId: string) {
		if (!draggingId || draggingId === overId) return;
		dragOverId = overId;
		const fromIndex = orderedModules.findIndex((m) => m.id === draggingId);
		const toIndex = orderedModules.findIndex((m) => m.id === overId);
		if (fromIndex === -1 || toIndex === -1) return;
		const next = [...orderedModules];
		const [moved] = next.splice(fromIndex, 1);
		next.splice(toIndex, 0, moved);
		orderedModules = next;
	}

	async function onModuleDrop() {
		draggingId = null;
		dragOverId = null;
		const orderedIds = orderedModules.map((m) => m.id);
		const form = new FormData();
		form.set('orderedIds', JSON.stringify(orderedIds));
		const res = await fetch('?/reorderModules', { method: 'POST', body: form });
		if (res.ok) {
			await invalidateAll();
		} else {
			toast.error('Gagal menyimpan urutan modul.');
			await invalidateAll();
		}
	}

	// --- Sub Modul tab ---
	let menuItemFormOpen = $state(false);
	let editingMenuItem = $state<MenuItemRecord | null>(null);
	let deleteMenuItemOpen = $state(false);
	let deletingMenuItem = $state<MenuItemRecord | null>(null);
	let deleteMenuItemLoading = $state(false);
	let deleteMenuItemForm: HTMLFormElement | undefined = $state();

	function openCreateMenuItem() {
		editingMenuItem = null;
		menuItemFormOpen = true;
	}
	function openEditMenuItem(menuItem: MenuItemRecord) {
		editingMenuItem = menuItem;
		menuItemFormOpen = true;
	}
	function openDeleteMenuItem(menuItem: MenuItemRecord) {
		deletingMenuItem = menuItem;
		deleteMenuItemOpen = true;
	}

	// Drag-and-drop reordering of Sub Modul, scoped to one Modul at a time.
	// A Modul must always be selected — order and "Add Sub Modul" are both contextual to it.
	const subModuleFilterOptions = $derived(data.modules.map((m) => ({ value: m.key, label: m.label })));
	let subModuleFilter = $state(data.modules[0]?.key ?? '');

	let moduleMenuItems = $derived(
		subModuleFilter
			? data.allMenuItems.filter((m) => m.moduleKey === subModuleFilter).sort((a, b) => a.order - b.order)
			: []
	);

	// Group chips narrow a long Modul down to one Group, so a drag only has to cross that Group's
	// rows. Same order as the sidebar: ungrouped first, then Master → Transaksi → Report.
	let groupFilter = $state<MenuGroupLevel | 'all'>('all');
	let groupChips = $derived([
		{ value: 'all' as const, label: 'Semua', count: moduleMenuItems.length },
		...([0, ...MENU_GROUP_ORDER] as MenuGroupLevel[])
			.map((level) => ({
				value: level,
				label: level === 0 ? 'Tanpa Group' : MENU_GROUP_LABEL[level],
				count: moduleMenuItems.filter((m) => m.level === level).length
			}))
			.filter((chip) => chip.count > 0)
	]);
	// Falls back to "Semua" once the picked Group has no rows left (e.g. its last one was moved out).
	let shownGroup = $derived(groupChips.some((c) => c.value === groupFilter) ? groupFilter : 'all');

	let orderedMenuItems = $state<MenuItemRecord[]>([]);
	$effect(() => {
		orderedMenuItems =
			shownGroup === 'all' ? moduleMenuItems : moduleMenuItems.filter((m) => m.level === shownGroup);
	});

	let draggingMenuItemId = $state<string | null>(null);
	let dragOverMenuItemId = $state<string | null>(null);

	function onMenuItemDragStart(id: string) {
		draggingMenuItemId = id;
	}

	function onMenuItemDragOver(overId: string) {
		if (!draggingMenuItemId || draggingMenuItemId === overId) return;
		dragOverMenuItemId = overId;
		const fromIndex = orderedMenuItems.findIndex((m) => m.id === draggingMenuItemId);
		const toIndex = orderedMenuItems.findIndex((m) => m.id === overId);
		if (fromIndex === -1 || toIndex === -1) return;
		const next = [...orderedMenuItems];
		const [moved] = next.splice(fromIndex, 1);
		next.splice(toIndex, 0, moved);
		orderedMenuItems = next;
	}

	async function onMenuItemDrop() {
		draggingMenuItemId = null;
		dragOverMenuItemId = null;
		// The server renumbers the whole Modul from this list, so a Group's new order goes back into
		// the slots that Group held in the full list — the other Groups keep their places.
		let next = 0;
		const orderedIds =
			shownGroup === 'all'
				? orderedMenuItems.map((m) => m.id)
				: moduleMenuItems.map((m) => (m.level === shownGroup ? orderedMenuItems[next++].id : m.id));
		const form = new FormData();
		form.set('moduleKey', subModuleFilter);
		form.set('orderedIds', JSON.stringify(orderedIds));
		const res = await fetch('?/reorderMenuItems', { method: 'POST', body: form });
		if (res.ok) {
			await invalidateAll();
		} else {
			toast.error('Gagal menyimpan urutan sub modul.');
			await invalidateAll();
		}
	}
</script>

<svelte:head>
	<title>Modul & Sub Modul — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet refreshButton()}
	<Button
		type="button"
		variant="outline"
		size="icon"
		class="size-8"
		onclick={refreshData}
		disabled={refreshing}
		title="Muat ulang data"
	>
		<RefreshCw class={cn('size-3.5', refreshing && 'animate-spin')} />
	</Button>
{/snippet}

<PageHeader title="Modul & Sub Modul" />

<Tabs.Root value="modul">
	<Tabs.List>
		<Tabs.Trigger value="modul">Modul</Tabs.Trigger>
		<Tabs.Trigger value="sub-modul">Sub Modul</Tabs.Trigger>
	</Tabs.List>

	<Tabs.Content value="modul" class="mt-4">
		<!-- Same order as the grid toolbars elsewhere: add, then refresh, on the left. -->
		<div class="flex flex-wrap items-center gap-2 pb-3">
			<Button size="sm" class="h-8" onclick={openCreateModule}>
				<Plus />
				Add Modul
			</Button>
			{@render refreshButton()}
		</div>
		<p class="pb-2 text-xs text-muted-foreground">Geser (drag) baris pakai ikon ⣿ di kiri untuk mengatur urutan modul. Klik kanan → Edit / Delete, atau klik dua kali untuk Edit.</p>
		<div class="rounded-lg border">
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead class="w-8"></TableHead>
						<TableHead class="w-10"></TableHead>
						<TableHead>Nama Modul</TableHead>
						<TableHead class="text-right">Urutan</TableHead>
						<TableHead>Status</TableHead>
						<TableHead></TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{#each orderedModules as module (module.id)}
						{@const Icon = resolveIcon(module.icon)}
						<ContextMenu.Root>
							<ContextMenu.Trigger>
								{#snippet child({ props })}
									<TableRow
										{...props}
										draggable="true"
										ondragstart={() => onModuleDragStart(module.id)}
										ondragover={(e) => {
											e.preventDefault();
											onModuleDragOver(module.id);
										}}
										ondrop={(e) => {
											e.preventDefault();
											onModuleDrop();
										}}
										ondragend={() => {
											draggingId = null;
											dragOverId = null;
										}}
										ondblclick={() => openEditModule(module)}
										class={cn(
											'cursor-default transition-colors',
											draggingId === module.id && 'opacity-40',
											dragOverId === module.id && draggingId !== module.id && 'bg-accent'
										)}
									>
										<TableCell class="cursor-grab text-muted-foreground active:cursor-grabbing">
											<GripVertical class="size-4" />
										</TableCell>
										<TableCell>
											<div class="flex size-8 items-center justify-center rounded-md bg-muted">
												<Icon class="size-4" />
											</div>
										</TableCell>
										<TableCell class="font-medium">{module.label}</TableCell>
										<TableCell class="text-right">{module.order}</TableCell>
										<TableCell>
											<Badge variant={module.status === 'active' ? 'success' : 'secondary'}>
												{module.status === 'active' ? 'Active' : 'Inactive'}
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
													<DropdownMenu.Item onSelect={() => openEditModule(module)}>
														<Pencil />
														Edit
													</DropdownMenu.Item>
													<DropdownMenu.Item variant="destructive" onSelect={() => openDeleteModule(module)}>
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
								<ContextMenu.Item onSelect={() => openEditModule(module)}>
									<Pencil />
									Edit
								</ContextMenu.Item>
								<ContextMenu.Item variant="destructive" onSelect={() => openDeleteModule(module)}>
									<Trash2 />
									Delete
								</ContextMenu.Item>
							</ContextMenu.Content>
						</ContextMenu.Root>
					{/each}
				</TableBody>
			</Table>
		</div>
	</Tabs.Content>

	<Tabs.Content value="sub-modul" class="mt-4">
		<!-- Add and refresh first like every other toolbar; the Modul picker narrows the list, so it
		     takes the search box's place after them (its own row on a phone). -->
		<div class="flex flex-wrap items-end gap-2 pb-3">
			<Button size="sm" class="h-8" onclick={openCreateMenuItem}>
				<Plus />
				Add Sub Modul
			</Button>
			{@render refreshButton()}
			<div class="order-last grid w-full gap-1.5 sm:order-none sm:w-64">
				<Label for="sub-modul-filter" class="text-xs text-muted-foreground">Modul</Label>
				<Select.Root type="single" bind:value={subModuleFilter} onValueChange={() => (groupFilter = 'all')}>
					<Select.Trigger id="sub-modul-filter" class="h-8 w-full">
						{subModuleFilterOptions.find((o) => o.value === subModuleFilter)?.label ?? 'Pilih modul'}
					</Select.Trigger>
					<Select.Content>
						{#each subModuleFilterOptions as opt (opt.value)}
							<Select.Item value={opt.value} label={opt.label} />
						{/each}
					</Select.Content>
				</Select.Root>
			</div>
			{#if moduleMenuItems.length > 0}
				<!-- One sideways-scrolling row on a phone, like the Modul chips in the access matrix. -->
				<div role="group" aria-label="Group" class="order-last flex w-full gap-1.5 overflow-x-auto sm:order-none sm:w-auto sm:flex-wrap">
					{#each groupChips as chip (chip.value)}
						<button
							type="button"
							onclick={() => (groupFilter = chip.value)}
							aria-pressed={chip.value === shownGroup}
							class={cn(
								'flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap transition-colors',
								chip.value === shownGroup ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'
							)}
						>
							<span class="font-medium">{chip.label}</span>
							<span class={cn('text-xs tabular-nums', chip.value === shownGroup ? 'opacity-80' : 'text-muted-foreground')}>
								{chip.count}
							</span>
						</button>
					{/each}
				</div>
			{/if}
		</div>

		{#if !subModuleFilter}
			<p class="rounded-lg border p-8 text-center text-sm text-muted-foreground">
				Belum ada Modul. Tambahkan Modul terlebih dahulu di tab Modul.
			</p>
		{:else}
			<p class="pb-2 text-xs text-muted-foreground">
				Geser (drag) baris pakai ikon ⣿ di kiri untuk mengatur urutan sub modul dalam
				{shownGroup === 'all' ? 'modul ini' : 'group ini'}. Pilih Group di atas supaya daftarnya lebih pendek. Klik kanan → Edit /
				Delete, atau klik dua kali untuk Edit.
			</p>
			<div class="rounded-lg border">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead class="w-8"></TableHead>
							<TableHead>Nama Sub Modul</TableHead>
							<TableHead>Path</TableHead>
							<TableHead>Group</TableHead>
							<TableHead>Status</TableHead>
							<TableHead></TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{#if orderedMenuItems.length === 0}
							<TableRow>
								<td colspan="6" class="p-8 text-center text-sm text-muted-foreground">
									Belum ada sub modul di modul ini.
								</td>
							</TableRow>
						{:else}
							{#each orderedMenuItems as menuItem (menuItem.id)}
								<ContextMenu.Root>
									<ContextMenu.Trigger>
										{#snippet child({ props })}
											<TableRow
												{...props}
												draggable="true"
												ondragstart={() => onMenuItemDragStart(menuItem.id)}
												ondragover={(e) => {
													e.preventDefault();
													onMenuItemDragOver(menuItem.id);
												}}
												ondrop={(e) => {
													e.preventDefault();
													onMenuItemDrop();
												}}
												ondragend={() => {
													draggingMenuItemId = null;
													dragOverMenuItemId = null;
												}}
												ondblclick={() => openEditMenuItem(menuItem)}
												class={cn(
													'cursor-default transition-colors',
													draggingMenuItemId === menuItem.id && 'opacity-40',
													dragOverMenuItemId === menuItem.id && draggingMenuItemId !== menuItem.id && 'bg-accent'
												)}
											>
												<TableCell class="cursor-grab text-muted-foreground active:cursor-grabbing">
													<GripVertical class="size-4" />
												</TableCell>
												<TableCell class="max-w-[220px] truncate font-medium">{menuItem.label}</TableCell>
												<TableCell class="text-muted-foreground">{menuItem.path}</TableCell>
												<TableCell>
													{#if menuItem.level === 0}
														<span class="text-xs text-muted-foreground">—</span>
													{:else}
														<Badge variant="secondary">{MENU_GROUP_LABEL[menuItem.level]}</Badge>
													{/if}
												</TableCell>
												<TableCell>
													<Badge variant={menuItem.status === 'active' ? 'success' : 'secondary'}>
														{menuItem.status === 'active' ? 'Active' : 'Inactive'}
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
															<DropdownMenu.Item onSelect={() => openEditMenuItem(menuItem)}>
																<Pencil />
																Edit
															</DropdownMenu.Item>
															<DropdownMenu.Item variant="destructive" onSelect={() => openDeleteMenuItem(menuItem)}>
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
										<ContextMenu.Item onSelect={() => openEditMenuItem(menuItem)}>
											<Pencil />
											Edit
										</ContextMenu.Item>
										<ContextMenu.Item variant="destructive" onSelect={() => openDeleteMenuItem(menuItem)}>
											<Trash2 />
											Delete
										</ContextMenu.Item>
									</ContextMenu.Content>
								</ContextMenu.Root>
							{/each}
						{/if}
					</TableBody>
				</Table>
			</div>
		{/if}
	</Tabs.Content>
</Tabs.Root>

<ModuleFormDialog bind:open={moduleFormOpen} module={editingModule} />
<MenuItemFormDialog
	bind:open={menuItemFormOpen}
	menuItem={editingMenuItem}
	fixedModuleKey={subModuleFilter}
	defaultLevel={shownGroup === 'all' ? 0 : shownGroup}
	moduleOptions={data.moduleOptions}
	allMenuItems={data.allMenuItems}
/>

<form
	bind:this={deleteModuleForm}
	method="POST"
	action="?/deleteModule"
	class="hidden"
	use:enhance={() => {
		deleteModuleLoading = true;
		return async ({ result, update }) => {
			deleteModuleLoading = false;
			if (result.type === 'success') {
				toast.success('Modul berhasil dihapus.');
				deleteModuleOpen = false;
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Gagal menghapus modul.');
			}
			await update({ reset: false });
		};
	}}
>
	<input type="hidden" name="id" value={deletingModule?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={deleteModuleOpen}
	title="Hapus modul?"
	description={(() => {
		const count = data.allMenuItems.filter((m) => m.moduleKey === deletingModule?.key).length;
		const base = `Modul "${deletingModule?.label ?? ''}" akan dihapus permanen.`;
		return count > 0
			? `${base} ${count} Sub Modul di dalamnya (beserta akses yang sudah diatur per user) akan ikut terhapus.`
			: base;
	})()}
	loading={deleteModuleLoading}
	onConfirm={() => deleteModuleForm?.requestSubmit()}
/>

<form
	bind:this={deleteMenuItemForm}
	method="POST"
	action="?/deleteMenuItem"
	class="hidden"
	use:enhance={() => {
		deleteMenuItemLoading = true;
		return async ({ result, update }) => {
			deleteMenuItemLoading = false;
			if (result.type === 'success') {
				toast.success('Sub modul berhasil dihapus.');
				deleteMenuItemOpen = false;
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Gagal menghapus sub modul.');
			}
			await update({ reset: false });
		};
	}}
>
	<input type="hidden" name="id" value={deletingMenuItem?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={deleteMenuItemOpen}
	title="Hapus sub modul?"
	description={`Sub modul "${deletingMenuItem?.label ?? ''}" akan dihapus permanen.`}
	loading={deleteMenuItemLoading}
	onConfirm={() => deleteMenuItemForm?.requestSubmit()}
/>
