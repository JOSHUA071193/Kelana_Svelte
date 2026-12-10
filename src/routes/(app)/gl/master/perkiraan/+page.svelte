<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Switch } from '$lib/components/ui/switch';
	import { toast } from '$lib/components/ui/sonner';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Copy from '@lucide/svelte/icons/copy';
	import Ban from '@lucide/svelte/icons/ban';
	import { formatNumber } from '$lib/format';
	import { needsNoSeri, type Option, type Perkiraan } from '$lib/types/perkiraan';

	let { data } = $props();

	const yesNo = [
		{ value: 'yes', label: 'Ya' },
		{ value: 'no', label: 'Tidak' }
	];

	/** The old grid (mPerkiraan1 grid1), without its hidden address/tax/audit columns. */
	const columns: DataTableColumn[] = [
		{ key: 'accountNo', label: 'Kode Perkiraan#', sortable: true, filter: 'text', hideable: false },
		{ key: 'accountName', label: 'Nama Perkiraan', sortable: true, filter: 'text' },
		{ key: 'tipePosted', label: 'Perkiraan Posting ?', align: 'center', filter: 'select', filterOptions: yesNo },
		{ key: 'tipeAccount', label: 'Tipe Account', sortable: true, filter: 'text', groupable: true, format: (v) => String(v ?? '').trim() },
		{ key: 'noSeri', label: 'No.Seri', sortable: true, filter: 'text' },
		{ key: 'aktif', label: 'Aktif ?', align: 'center', filter: 'select', filterOptions: yesNo },
		{ key: 'currId', label: 'Curr ID', sortable: true, filter: 'text', groupable: true }
	];

	let picked = $state<string | null>(null);

	/* --- Add / Edit / Duplicate --------------------------------------------------------------- */
	let formOpen = $state(false);
	/** The account being edited; null for a new one (blank, or a copy when `copyOf` is set). */
	let editing = $state<Perkiraan | null>(null);
	let copyOf = $state<Perkiraan | null>(null);
	let saving = $state(false);
	let f = $state({ accountNo: '', accountName: '', tipeAccount: '', currId: '', tipePosted: true, noSeri: '', aktif: true });

	/** A new account starts like the old `New` rule: Posting, KAS, RP. */
	function openForm(item: Perkiraan | null, copy: Perkiraan | null = null) {
		editing = item;
		copyOf = copy;
		const src = item ?? copy;
		if (src) picked = src.id;
		f = {
			accountNo: item?.accountNo ?? '',
			accountName: src?.accountName ?? '',
			tipeAccount: src?.tipeAccount ?? data.lookups.tipeAccount.find((o) => o.value.trim() === 'KAS')?.value ?? '',
			currId: src?.currId ?? (data.lookups.currency.some((o) => o.value === 'RP') ? 'RP' : (data.lookups.currency[0]?.value ?? '')),
			tipePosted: src?.tipePosted ?? true,
			noSeri: item?.noSeri ?? '',
			aktif: item?.aktif ?? true
		};
		formOpen = true;
	}

	const showNoSeri = $derived(needsNoSeri(f.tipeAccount, f.tipePosted));
	const withCurrent = (opts: Option[], v: string) => (v && !opts.some((o) => o.value === v) ? [...opts, { value: v, label: `${v.trim()} (tidak ada di master)` }] : opts);
	const tipeOptions = $derived(withCurrent(data.lookups.tipeAccount, f.tipeAccount));
	const currOptions = $derived(withCurrent(data.lookups.currency, f.currId));

	/* --- Nonaktifkan ---------------------------------------------------------------------------- */
	let removing = $state<Perkiraan | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();
</script>

<svelte:head>
	<title>Daftar Perkiraan — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Daftar Perkiraan">
	{#snippet actions()}
		<Button onclick={() => openForm(null)}><Plus /> Tambah</Button>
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
		Daftar Perkiraan <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari kode, nama, tipe account, no.seri..."
	>
		{#snippet row(item: Perkiraan)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow
							{...props}
							onclick={() => (picked = item.id)}
							ondblclick={() => openForm(item)}
							data-state={picked === item.id ? 'selected' : undefined}
							class="cursor-default"
						>
							<TableCell class="font-medium tabular-nums">{item.accountNo}</TableCell>
							<TableCell>{item.accountName}</TableCell>
							<TableCell class="text-center"><Checkbox checked={item.tipePosted} disabled aria-label="Perkiraan Posting" /></TableCell>
							<TableCell>{item.tipeAccount.trim()}</TableCell>
							<TableCell>{item.noSeri}</TableCell>
							<TableCell class="text-center"><Checkbox checked={item.aktif} disabled aria-label="Aktif" /></TableCell>
							<TableCell>{item.currId}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openForm(item)}><Pencil /> Edit</ContextMenu.Item>
					<ContextMenu.Item onSelect={() => openForm(null, item)}><Copy /> Duplicate</ContextMenu.Item>
					{#if item.aktif}
						<ContextMenu.Item
							class="text-destructive"
							onSelect={() => {
								picked = item.id;
								removing = item;
								confirmOpen = true;
							}}><Ban /> Nonaktifkan</ContextMenu.Item
						>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">Klik kanan baris → Edit / Duplicate / Nonaktifkan, atau klik dua kali untuk Edit.</p>
</div>

{#snippet pick(name: 'tipeAccount' | 'currId', label: string, options: Option[])}
	{@const shown = options.find((o) => o.value === f[name])?.label ?? 'Pilih…'}
	<div class="grid min-w-0 gap-1.5">
		<Label for={`p-${name}`}>{label} *</Label>
		<!-- A hidden input, not the Select's own, so a value with a leading space posts unchanged. -->
		<input type="hidden" {name} value={f[name]} />
		<Select.Root type="single" value={f[name]} onValueChange={(x) => (f[name] = x)}>
			<Select.Trigger id={`p-${name}`} class="w-full min-w-0" title={shown}><span class="truncate">{shown}</span></Select.Trigger>
			<Select.Content>
				{#each options as o (o.value)}
					<Select.Item value={o.value} label={o.label} />
				{/each}
			</Select.Content>
		</Select.Root>
	</div>
{/snippet}

<Dialog.Root bind:open={formOpen}>
	<Dialog.Content class="grid-cols-1 sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title>
				{editing ? `Edit Perkiraan ${editing.accountNo}` : copyOf ? `Duplicate Perkiraan ${copyOf.accountNo}` : 'Tambah Perkiraan'}
			</Dialog.Title>
			<Dialog.Description>Kode, nama dan No.Seri otomatis huruf besar. Tanda * wajib diisi.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/save"
			use:enterToNext
			class="grid min-w-0 gap-5"
			use:enhance={() => {
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success(editing ? 'Perkiraan diperbarui.' : 'Perkiraan ditambahkan.');
						formOpen = false;
						const focusId = (result.data as { focusId?: string })?.focusId;
						const url = new URL(pageState.url);
						url.searchParams.delete('page');
						if (focusId) url.searchParams.set('focus', focusId);
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={editing?.id ?? ''} />
			<input type="hidden" name="tipePosted" value={String(f.tipePosted)} />
			<input type="hidden" name="aktif" value={String(f.aktif)} />

			<section class="grid gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">General</h3>
				<div class="grid gap-3 sm:grid-cols-2">
					<div class="grid min-w-0 gap-1.5">
						<Label for="p-accountNo">Kode Perkiraan# *</Label>
						<Input id="p-accountNo" name="accountNo" bind:value={f.accountNo} maxlength={25} required class="uppercase" />
					</div>
					{@render pick('currId', 'Curr ID', currOptions)}
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label for="p-accountName">Nama Perkiraan *</Label>
						<Input id="p-accountName" name="accountName" bind:value={f.accountName} maxlength={250} required class="uppercase" />
					</div>
					{@render pick('tipeAccount', 'Tipe Account', tipeOptions)}
					<div class="flex min-w-0 items-center justify-between gap-2 self-end rounded-md border px-3 py-2">
						<Label for="p-tipePosted" class="truncate">Perkiraan Posting ?</Label>
						<!-- The old edit form shows it read-only. -->
						<Switch id="p-tipePosted" checked={f.tipePosted} disabled={!!editing} onCheckedChange={(x) => (f.tipePosted = x)} />
					</div>
					<!-- Hidden, not removed: like the old form, a stored No.Seri stays when the field is not shown. -->
					<div class={['grid min-w-0 gap-1.5', !showNoSeri && 'hidden']}>
						<Label for="p-noSeri">No.Seri * <span class="font-normal text-muted-foreground">(4 karakter)</span></Label>
						<Input id="p-noSeri" name="noSeri" bind:value={f.noSeri} maxlength={4} class="uppercase" />
					</div>
					{#if editing}
						<div class="flex min-w-0 items-center justify-between gap-2 self-end rounded-md border px-3 py-2">
							<Label for="p-aktif" class="truncate">Aktif ?</Label>
							<Switch id="p-aktif" checked={f.aktif} onCheckedChange={(x) => (f.aktif = x)} />
						</div>
					{/if}
				</div>
				{#if !showNoSeri}
					<p class="text-xs text-muted-foreground">No.Seri hanya untuk Tipe Account KAS atau BANK yang Perkiraan Posting.</p>
				{/if}
			</section>

			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (formOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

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
				toast.success('Perkiraan dinonaktifkan.');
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
	title="Nonaktifkan perkiraan?"
	description={removing
		? `${removing.accountNo} — ${removing.accountName} akan dinonaktifkan. Perkiraan dipakai jurnal, piutang/hutang dan laporan GL, jadi tidak dihapus; aktifkan lagi lewat Edit.`
		: ''}
	confirmLabel="Nonaktifkan"
	cancelLabel="Batal"
	loading={removeLoading}
	onConfirm={() => removeForm?.requestSubmit()}
/>
