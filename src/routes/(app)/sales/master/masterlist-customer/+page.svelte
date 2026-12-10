<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { toast } from '$lib/components/ui/sonner';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import ArrowRightLeft from '@lucide/svelte/icons/arrow-right-left';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Eye from '@lucide/svelte/icons/eye';
	import { formatNumber } from '$lib/format';
	import type { AvailableCustomer, MasterListRow } from '$lib/server/repositories/masterlist';

	let { data } = $props();

	/** mCustomerBySalesman3 grid1, in its order. */
	const columns: DataTableColumn[] = [
		{ key: 'customerId', label: 'Customer ID', sortable: true, filter: 'text', hideable: false },
		{ key: 'namaCustGroup', label: 'Cust Group', sortable: true, filter: 'text', groupable: true },
		{ key: 'customerName', label: 'Nama Customer', sortable: true, filter: 'text' },
		{ key: 'kota', label: 'Kota', sortable: true, filter: 'text', groupable: true },
		{ key: 'areaSales', label: 'Area Sales', sortable: true, filter: 'text', groupable: true },
		{ key: 'namaAreaSales', label: 'Nama Area Sales', sortable: true, filter: 'text' },
		{ key: 'tipeHarga', label: 'Tipe Harga', sortable: true, filter: 'text', groupable: true }
	];

	const salesmanName = $derived(data.salesmen.find((m) => m.value === data.salesmanId)?.label ?? '');

	/** Picking a divisi or salesman reloads the grids below it (and resets their paging). */
	function pick(params: Record<string, string | null>) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		for (const k of [...url.searchParams.keys()]) if (k.startsWith('cust_')) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}

	/** A salesman's row menu acts on that salesman: make it the selected one first. */
	let switching = $state(false);
	async function withSalesman(id: string, then: () => void) {
		if (data.salesmanId !== id) {
			switching = true;
			await pick({ divisi: data.divisiId, salesman: id });
			switching = false;
		}
		then();
	}

	/* --- "View": the salesman's MasterList Customer in a popup ------------------------------ */
	let viewOpen = $state(false);
	function openView(id: string) {
		viewOpen = true;
		withSalesman(id, () => {});
	}
	function openTransfer() {
		toSalesman = '';
		transferOpen = true;
	}

	/* --- "+ CustomerList" ------------------------------------------------------------------ */
	let addOpen = $state(false);
	let addLoading = $state(false);
	let addSaving = $state(false);
	let available = $state<AvailableCustomer[]>([]);
	let ticked = $state<Set<string>>(new Set());
	let addSearch = $state('');

	const shown = $derived.by(() => {
		const q = addSearch.trim().toLowerCase();
		if (!q) return available;
		return available.filter((c) => [c.customerId, c.customerName, c.customerAddress, c.areaSales, c.tipeHarga].some((v) => v.toLowerCase().includes(q)));
	});
	const allShownTicked = $derived(shown.length > 0 && shown.every((c) => ticked.has(c.customerId)));

	async function openAdd() {
		addOpen = true;
		addLoading = true;
		addSearch = '';
		ticked = new Set();
		try {
			const res = await fetch(`${pageState.url.pathname}/available?divisi=${encodeURIComponent(data.divisiId)}`);
			if (!res.ok) throw new Error(String(res.status));
			available = await res.json();
		} catch {
			toast.error('Gagal memuat daftar customer.');
			available = [];
		} finally {
			addLoading = false;
		}
	}
	function toggle(id: string, on: boolean) {
		const next = new Set(ticked);
		if (on) next.add(id);
		else next.delete(id);
		ticked = next;
	}
	function toggleShown(on: boolean) {
		const next = new Set(ticked);
		for (const c of shown) on ? next.add(c.customerId) : next.delete(c.customerId);
		ticked = next;
	}

	/* --- "Trans Mapping Cust" ------------------------------------------------------------- */
	let transferOpen = $state(false);
	let transferSaving = $state(false);
	let toSalesman = $state('');
	const transferChoices = $derived(data.allSalesmen.filter((m) => m.value !== data.salesmanId));

	/* --- Delete ----------------------------------------------------------------------------- */
	let removing = $state<MasterListRow | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();
	let picked = $state<string | null>(null);
</script>

<svelte:head>
	<title>MasterList Customer - Salesman — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="MasterList Customer - Salesman" />

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

{#snippet pickTable(title: string, codeLabel: string, nameLabel: string, items: { value: string; label: string }[], selected: string, onpick: (v: string) => void, menu?: boolean)}
	<section class="min-w-0">
		<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
			{title} <span class="text-muted-foreground">({formatNumber(items.length)})</span>
		</h2>
		<div class="max-h-72 overflow-auto rounded-md border">
			<table class="w-full text-sm">
				<thead class="sticky top-0 bg-background">
					<tr class="border-b text-left text-muted-foreground">
						<th class="px-3 py-2 font-medium">{codeLabel}</th>
						<th class="px-3 py-2 font-medium">{nameLabel}</th>
					</tr>
				</thead>
				<tbody>
					{#each items as it (it.value)}
						{#snippet line(props: Record<string, unknown> = {})}
							<tr
								{...props}
								onclick={() => onpick(it.value)}
								ondblclick={menu ? () => openView(it.value) : undefined}
								class={['cursor-default border-b last:border-0 hover:bg-muted/50', selected === it.value && 'bg-muted font-medium']}
							>
								<td class="px-3 py-2">{it.value}</td>
								<td class="px-3 py-2">{it.label}</td>
							</tr>
						{/snippet}
						{#if menu}
							<ContextMenu.Root>
								<ContextMenu.Trigger>
									{#snippet child({ props })}{@render line(props)}{/snippet}
								</ContextMenu.Trigger>
								<ContextMenu.Content>
									<ContextMenu.Item onSelect={() => openView(it.value)}><Eye /> View</ContextMenu.Item>
									<ContextMenu.Item onSelect={() => withSalesman(it.value, openAdd)}><UserPlus /> + CustomerList</ContextMenu.Item>
									<ContextMenu.Item onSelect={() => withSalesman(it.value, openTransfer)}><ArrowRightLeft /> Trans Mapping Cust</ContextMenu.Item>
								</ContextMenu.Content>
							</ContextMenu.Root>
						{:else}
							{@render line()}
						{/if}
					{:else}
						<tr><td colspan="2" class="px-3 py-6 text-center text-muted-foreground">Tidak ada data.</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/snippet}

<div class="mt-4 grid gap-6 lg:grid-cols-2">
	{@render pickTable('Divisi', 'Divisi ID', 'Nama Divisi', data.divisi, data.divisiId, (v) => pick({ divisi: v, salesman: null }))}
	{@render pickTable('Salesman', 'Salesman ID', 'Nama Salesman', data.salesmen, data.salesmanId, (v) => pick({ divisi: data.divisiId, salesman: v }), true)}
</div>

<p class="mt-2 text-xs text-muted-foreground">
	Klik kanan salesman → <strong>View</strong> (atau klik dua kali) untuk MasterList Customer-nya; juga + CustomerList dan Trans Mapping Cust.
</p>

<Dialog.Root bind:open={viewOpen}>
	<!-- grid-cols-1 + min-w-0: the dialog is a grid, and without them the table's width would push
	     the dialog wider than the screen instead of scrolling inside its own box. -->
	<Dialog.Content class="grid-cols-1 sm:max-w-[min(1400px,95vw)]">
	<Dialog.Header class="pr-8">
		<Dialog.Title>
			MasterList Customer
			{#if salesmanName}<span class="font-normal text-muted-foreground">— {salesmanName} ({data.salesmanId})</span>{/if}
		</Dialog.Title>
		<Dialog.Description>{formatNumber(data.result.total)} customer di MasterList salesman ini.</Dialog.Description>
	</Dialog.Header>
	{#if data.salesmanId}
		<div class="flex flex-wrap gap-2">
			<Button size="sm" onclick={openAdd}><UserPlus /> + CustomerList</Button>
			<Button size="sm" variant="outline" onclick={openTransfer}><ArrowRightLeft /> Trans Mapping Cust</Button>
		</div>
	{/if}
	<div class="min-w-0">
	{#if switching}
		<div class="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><LoaderCircle class="size-4 animate-spin" /> Memuat…</div>
	{:else}
	<DataTable
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		paramPrefix="cust_"
		pageSizes={[15, 30, 50, 100]}
		searchPlaceholder="Cari customer, group, kota, area..."
	>
		{#snippet row(item: MasterListRow)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} onclick={() => (picked = item.id)} data-state={picked === item.id ? 'selected' : undefined} class="cursor-default">
							<TableCell class="font-medium">{item.customerId}</TableCell>
							<TableCell>{item.namaCustGroup}</TableCell>
							<TableCell class="max-w-[320px] truncate" title={item.customerName}>{item.customerName}</TableCell>
							<TableCell>{item.kota}</TableCell>
							<TableCell>{item.areaSales}</TableCell>
							<TableCell>{item.namaAreaSales}</TableCell>
							<TableCell>{item.tipeHarga}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item
						class="text-destructive"
						onSelect={() => {
							picked = item.id;
							removing = item;
							confirmOpen = true;
						}}><Trash /> Delete</ContextMenu.Item
					>
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	{/if}
	</div>
	<p class="text-xs text-muted-foreground">Klik kanan customer → Delete untuk melepasnya dari salesman.</p>
	</Dialog.Content>
</Dialog.Root>

<!-- + CustomerList -->
<Dialog.Root bind:open={addOpen}>
	<Dialog.Content class="max-h-[90vh] sm:max-w-4xl">
		<Dialog.Header>
			<Dialog.Title>+ CustomerList — {salesmanName} ({data.salesmanId})</Dialog.Title>
			<Dialog.Description>Customer aktif yang belum masuk MasterList salesman mana pun di divisi ini. Centang lalu Proses MasterList.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/add"
			class="grid min-h-0 gap-3"
			use:enhance={() => {
				addSaving = true;
				return async ({ result }) => {
					addSaving = false;
					if (result.type === 'success') {
						const r = result.data as { added?: number; skipped?: number };
						toast.success(`${formatNumber(r.added ?? 0)} customer masuk MasterList.` + (r.skipped ? ` ${r.skipped} dilewati (sudah ada).` : ''));
						addOpen = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="divisiId" value={data.divisiId} />
			<input type="hidden" name="salesmanId" value={data.salesmanId} />
			{#each [...ticked] as id (id)}<input type="hidden" name="customerId" value={id} />{/each}

			<div class="flex flex-wrap items-center gap-3">
				<Input bind:value={addSearch} placeholder="Cari ID, nama, alamat, area..." class="max-w-sm" />
				<span class="text-sm text-muted-foreground">{formatNumber(ticked.size)} dicentang · {formatNumber(shown.length)} tampil dari {formatNumber(available.length)}</span>
			</div>
			<div class="max-h-[55vh] overflow-auto rounded-md border">
				{#if addLoading}
					<div class="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><LoaderCircle class="size-4 animate-spin" /> Memuat…</div>
				{:else}
					<table class="w-full text-sm">
						<thead class="sticky top-0 bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="w-10 px-3 py-2"><Checkbox checked={allShownTicked} onCheckedChange={(v) => toggleShown(v === true)} aria-label="Centang semua yang tampil" /></th>
								<th class="px-3 py-2 font-medium">Customer ID</th>
								<th class="px-3 py-2 font-medium">Nama Customer</th>
								<th class="px-3 py-2 font-medium">Alamat</th>
								<th class="px-3 py-2 font-medium">Tipe Harga</th>
								<th class="px-3 py-2 font-medium">Area Sales</th>
							</tr>
						</thead>
						<tbody>
							{#each shown as c (c.customerId)}
								<tr class="cursor-default border-b last:border-0 hover:bg-muted/50" onclick={() => toggle(c.customerId, !ticked.has(c.customerId))}>
									<td class="px-3 py-1.5"><Checkbox checked={ticked.has(c.customerId)} onclick={(e) => e.stopPropagation()} onCheckedChange={(v) => toggle(c.customerId, v === true)} /></td>
									<td class="px-3 py-1.5 font-medium">{c.customerId}</td>
									<td class="px-3 py-1.5">{c.customerName}</td>
									<td class="max-w-[280px] truncate px-3 py-1.5" title={c.customerAddress}>{c.customerAddress}</td>
									<td class="px-3 py-1.5">{c.tipeHarga}</td>
									<td class="px-3 py-1.5">{c.areaSales}</td>
								</tr>
							{:else}
								<tr><td colspan="6" class="px-3 py-6 text-center text-muted-foreground">Tidak ada customer yang bisa ditambahkan.</td></tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (addOpen = false)} disabled={addSaving}>Kembali</Button>
				<Button type="submit" disabled={addSaving || ticked.size === 0}>
					{#if addSaving}<LoaderCircle class="animate-spin" />{/if}
					Proses MasterList ({formatNumber(ticked.size)})
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<!-- Trans Mapping Cust -->
<Dialog.Root bind:open={transferOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Trans Mapping Cust</Dialog.Title>
			<Dialog.Description>
				Semua customer di MasterList <strong>{salesmanName}</strong> dipindahkan ke salesman yang dipilih.
			</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/transfer"
			class="grid gap-4"
			use:enhance={() => {
				transferSaving = true;
				return async ({ result }) => {
					transferSaving = false;
					if (result.type === 'success') {
						toast.success(`${formatNumber((result.data as { moved?: number })?.moved ?? 0)} customer dipindahkan.`);
						transferOpen = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="fromSalesman" value={data.salesmanId} />
			<input type="hidden" name="toSalesman" value={toSalesman} />
			<div class="grid gap-1.5">
				<Label for="tm-pick">Pilih Salesman *</Label>
				<Select.Root type="single" value={toSalesman} onValueChange={(v) => (toSalesman = v)}>
					<Select.Trigger id="tm-pick" class="w-full">
						{transferChoices.find((o) => o.value === toSalesman)?.label ?? 'Pilih salesman…'}
					</Select.Trigger>
					<Select.Content>
						{#each transferChoices as o (o.value)}
							<Select.Item value={o.value} label={`${o.label} (${o.value})`} />
						{/each}
					</Select.Content>
				</Select.Root>
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (transferOpen = false)} disabled={transferSaving}>Batal</Button>
				<Button type="submit" disabled={transferSaving || !toSalesman}>
					{#if transferSaving}<LoaderCircle class="animate-spin" />{/if}
					Pindahkan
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
				toast.success('Customer dilepas dari MasterList.');
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="lineId" value={removing?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title="Yakin data ini mau dihapuskan?"
	description={removing ? `${removing.customerId} — ${removing.customerName} dilepas dari MasterList ${salesmanName}. Customernya sendiri tidak terhapus.` : ''}
	confirmLabel="Hapus"
	cancelLabel="Batal"
	loading={removeLoading}
	onConfirm={() => removeForm?.requestSubmit()}
/>
