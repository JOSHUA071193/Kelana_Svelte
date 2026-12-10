<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import LookupSearch from '$lib/components/shared/lookup-search.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Switch } from '$lib/components/ui/switch';
	import { toast } from '$lib/components/ui/sonner';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { USER_TYPES, linkOf, type MobileUser } from '$lib/types/mobile-user';
	import { tglMobile } from '$lib/types/mobile-aktivitas';

	let { data } = $props();

	const AKTIF = [
		{ value: '1', label: 'Ya' },
		{ value: '0', label: 'Tidak' }
	];
	/** mMobile_UserSetup grid1. */
	const columns: DataTableColumn[] = [
		{ key: 'username', label: 'Nama User', sortable: true, filter: 'text', hideable: false },
		{ key: 'registered', label: 'Aktif ?', sortable: true, filter: 'select', filterOptions: AKTIF },
		{ key: 'userType', label: 'User Type', sortable: true, filter: 'select', filterOptions: USER_TYPES.map((t) => ({ value: t, label: t })) },
		{ key: 'namaSalesman', label: 'Nama Salesman', sortable: true, filter: 'text' },
		{ key: 'namaTeknisi', label: 'Nama Teknisi', sortable: true, filter: 'text' },
		{ key: 'userinput', label: 'User Input', sortable: true, filter: 'text' },
		{ key: 'dateinput', label: 'Tgl Dibuat', sortable: true, type: 'date' },
		{ key: 'useredit', label: 'User Edit', sortable: true, filter: 'text' },
		{ key: 'dateedit', label: 'Tgl Edit', sortable: true, type: 'date' },
		{ key: 'deactivatedBy', label: 'Di Non-Aktifkan Oleh', sortable: true, filter: 'text' },
		{ key: 'deactivatedAt', label: 'Tgl di Non-Aktifkan', sortable: true, type: 'date' }
	];

	const salesOptions = $derived(data.links.salesman.map((o) => ({ label: `${o.id} — ${o.nama}`, id: o.id })));
	const tekOptions = $derived(data.links.teknisi.map((o) => ({ label: `${o.id} — ${o.nama}`, id: o.id })));
	const labelOf = (list: { id: string; nama: string }[], id: string) => {
		const o = list.find((x) => x.id === id);
		return o ? `${o.id} — ${o.nama}` : id;
	};

	/* --- Buat Account / Edit ------------------------------------------------------------------- */
	type Mode = { kind: 'create' } | { kind: 'edit'; user: MobileUser };
	let mode = $state<Mode | null>(null);
	let open = $state(false);
	let busy = $state(false);
	let username = $state('');
	let userType = $state('');
	let registered = $state(true);
	let salesmanId = $state('');
	let teknisiId = $state('');
	let salesDisplay = $state('');
	let tekDisplay = $state('');
	const link = $derived(linkOf(userType));

	function openCreate() {
		mode = { kind: 'create' };
		username = '';
		userType = '';
		registered = true;
		salesmanId = teknisiId = salesDisplay = tekDisplay = '';
		open = true;
	}
	function openEdit(user: MobileUser) {
		mode = { kind: 'edit', user };
		username = user.username;
		userType = user.userType;
		registered = user.registered;
		salesmanId = user.salesmanId;
		teknisiId = user.teknisiId;
		salesDisplay = user.salesmanId ? labelOf(data.links.salesman, user.salesmanId) : '';
		tekDisplay = user.teknisiId ? labelOf(data.links.teknisi, user.teknisiId) : '';
		open = true;
	}
	const ready = $derived(!!userType && (mode?.kind === 'edit' || username.trim() !== '') && (userType !== 'Sales' || salesmanId !== ''));

	const after = () => {
		busy = true;
		return async ({ result }: { result: { type: string; data?: Record<string, unknown> } }) => {
			busy = false;
			if (result.type === 'success') {
				open = false;
				toast.success(String(result.data?.message ?? 'Berhasil.'));
				await invalidateAll();
			} else if (result.type === 'failure') toast.error(String(result.data?.error ?? 'Terjadi kesalahan.'));
		};
	};
</script>

<svelte:head>
	<title>Setup User Mobile — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Setup User">
	{#snippet actions()}
		<Button onclick={openCreate}><UserPlus /> Buat Account</Button>
		<Button variant="outline" onclick={() => invalidateAll()}><RefreshCw /> Refresh</Button>
	{/snippet}
</PageHeader>

<div class="mt-4">
	<DataTable
		pageSizes={[20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari user, tipe, salesman, teknisi..."
	>
		{#snippet row(item: MobileUser)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => openEdit(item)} class="cursor-default">
							<TableCell class="font-medium whitespace-nowrap">{item.username}</TableCell>
							<TableCell>{#if item.registered}<Check class="size-4" />{/if}</TableCell>
							<TableCell class="whitespace-nowrap">{item.userType}</TableCell>
							<TableCell>{item.namaSalesman || item.salesmanId}</TableCell>
							<TableCell>{item.namaTeknisi || item.teknisiId}</TableCell>
							<TableCell>{item.userinput}</TableCell>
							<TableCell class="whitespace-nowrap">{tglMobile(item.dateinput)}</TableCell>
							<TableCell>{item.useredit}</TableCell>
							<TableCell class="whitespace-nowrap">{tglMobile(item.dateedit)}</TableCell>
							<TableCell>{item.deactivatedBy}</TableCell>
							<TableCell class="whitespace-nowrap">{tglMobile(item.deactivatedAt)}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		Akun aplikasi mobile. Klik dua kali atau klik kanan untuk Edit. Buat Account memberi akun baru password awal aplikasi mobile; teknisi dihubungkan lewat Edit.
	</p>
</div>

<Dialog.Root bind:open>
	<Dialog.Content class={mode?.kind === 'edit' ? 'sm:max-w-3xl' : 'sm:max-w-md'}>
		<Dialog.Header>
			<Dialog.Title>{mode?.kind === 'edit' ? `User ${mode.user.username}` : 'User Name Baru'}</Dialog.Title>
		</Dialog.Header>
		{#if mode}
			<form method="POST" action={mode.kind === 'edit' ? '?/update' : '?/create'} class="grid gap-4" use:enhance={after}>
				{#if mode.kind === 'edit'}<input type="hidden" name="id" value={mode.user.id} />{/if}
				<input type="hidden" name="userType" value={userType} />
				<input type="hidden" name="registered" value={registered ? '1' : '0'} />
				<input type="hidden" name="salesmanId" value={salesmanId} />
				<input type="hidden" name="teknisiId" value={teknisiId} />
				<div class={['grid gap-6', mode.kind === 'edit' && 'sm:grid-cols-2']}>
					<div class="grid content-start gap-3">
						<div class="grid gap-1.5">
							<Label for="mu-username">Nama User *</Label>
							{#if mode.kind === 'edit'}
								<div class="text-sm font-medium">{mode.user.username}</div>
							{:else}
								<Input id="mu-username" name="username" maxlength={50} bind:value={username} required />
							{/if}
						</div>
						{#if mode.kind === 'edit'}
							<div class="flex items-center gap-2">
								<Switch id="mu-aktif" checked={registered} onCheckedChange={(v) => (registered = v)} />
								<Label for="mu-aktif">Aktif ?</Label>
							</div>
						{/if}
						<div class="grid gap-1.5">
							<Label for="mu-type">Tipe User *</Label>
							<Select.Root type="single" value={userType} onValueChange={(v) => (userType = v)}>
								<Select.Trigger id="mu-type" class="w-full">{userType || 'Pilih…'}</Select.Trigger>
								<Select.Content>
									{#each USER_TYPES as t (t)}<Select.Item value={t} label={t} />{/each}
								</Select.Content>
							</Select.Root>
						</div>
						{#if link === 'salesman'}
							<div class="grid gap-1.5">
								<Label for="mu-sales">Kode Salesman {userType === 'Sales' ? '*' : ''}</Label>
								<LookupSearch
									id="mu-sales"
									options={salesOptions}
									bind:display={salesDisplay}
									placeholder="Pilih salesman..."
									onSelect={(o) => (salesmanId = String(o.id))}
									onClear={() => (salesmanId = '')}
								/>
							</div>
						{:else if link === 'teknisi' && mode.kind === 'edit'}
							<div class="grid gap-1.5">
								<Label for="mu-tek">Teknisi</Label>
								<LookupSearch
									id="mu-tek"
									options={tekOptions}
									bind:display={tekDisplay}
									placeholder="Pilih teknisi..."
									onSelect={(o) => (teknisiId = String(o.id))}
									onClear={() => (teknisiId = '')}
								/>
							</div>
						{/if}
						{#if mode.kind === 'edit'}
							<dl class="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1 text-sm">
								<dt class="text-muted-foreground">User Input</dt>
								<dd>{mode.user.userinput}</dd>
								<dt class="text-muted-foreground">Tgl Dibuat</dt>
								<dd>{tglMobile(mode.user.dateinput)}</dd>
							</dl>
						{/if}
					</div>
					{#if mode.kind === 'edit'}
						{@const u = mode.user}
						<div>
							<h3 class="mb-2 text-sm font-semibold">Aktivitas User</h3>
							<dl class="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1 text-sm">
								<dt class="text-muted-foreground">User Edit</dt>
								<dd>{u.useredit}</dd>
								<dt class="text-muted-foreground">Tgl Edit</dt>
								<dd>{tglMobile(u.dateedit)}</dd>
								<dt class="text-muted-foreground">Di Non-Aktifkan Oleh</dt>
								<dd>{u.deactivatedBy}</dd>
								<dt class="text-muted-foreground">Tgl di Non-Aktifkan</dt>
								<dd>{tglMobile(u.deactivatedAt)}</dd>
								<dt class="text-muted-foreground">Pwd Update At</dt>
								<dd>{tglMobile(u.pwdUpdateAt)}</dd>
								<dt class="text-muted-foreground">Pwd Update By</dt>
								<dd>{u.pwdUpdateBy}</dd>
								<dt class="text-muted-foreground">Login Terakhir</dt>
								<dd>{tglMobile(u.lastLoginAt)}</dd>
								<dt class="text-muted-foreground">Device Login Terakhir</dt>
								<dd>{u.lastLoginDevice}</dd>
							</dl>
						</div>
					{/if}
				</div>
				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (open = false)} disabled={busy}>Batal</Button>
					<Button type="submit" disabled={busy || !ready}>
						{#if busy}<LoaderCircle class="animate-spin" />{/if}
						{mode.kind === 'edit' ? 'Simpan' : 'Buat Account'}
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
