<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import UserSearch from '@lucide/svelte/icons/user-search';
	import { formatNumber } from '$lib/format';
	import type { SalesmanLinkRow } from '$lib/server/repositories/salesman-link';

	let { data } = $props();

	/** The old grid (mSalesman_Link1 grid1). */
	const columns: DataTableColumn[] = [
		{ key: 'userName', label: 'User Name System', sortable: true, filter: 'text', hideable: false },
		{ key: 'salesmanId', label: 'Salesman', sortable: true, filter: 'text' },
		{ key: 'namaSalesman', label: 'Nama Salesman', sortable: true, filter: 'text' }
	];

	let picked = $state<string | null>(null);
	let target = $state<SalesmanLinkRow | null>(null);
	let open = $state(false);
	let saving = $state(false);
	let salesmanId = $state('');

	function openLink(item: SalesmanLinkRow) {
		picked = item.id;
		target = item;
		salesmanId = '';
		open = true;
	}
</script>

<svelte:head>
	<title>Link Salesman dari User — KELANA ERP System</title>
</svelte:head>

<PageHeader title="Link Salesman dari User" />

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Link User - Salesman <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		pageSizes={[20, 50, 100]}
		searchPlaceholder="Cari user atau salesman..."
	>
		{#snippet row(item: SalesmanLinkRow)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow
							{...props}
							onclick={() => (picked = item.id)}
							ondblclick={() => openLink(item)}
							data-state={picked === item.id ? 'selected' : undefined}
							class="cursor-default"
						>
							<TableCell class="font-medium">{item.userName}</TableCell>
							<TableCell>{item.salesmanId}</TableCell>
							<TableCell>{item.namaSalesman}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openLink(item)}>
						<UserSearch />
						Link Salesman
					</ContextMenu.Item>
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		Hanya user dengan role Sales. Klik kanan (atau klik dua kali) user → <strong>Link Salesman</strong>.
	</p>
</div>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Link Salesman</Dialog.Title>
			<Dialog.Description>
				User <strong>{target?.userName}</strong> — sekarang: {target?.namaSalesman ? `${target.namaSalesman} (${target.salesmanId})` : 'belum ada salesman'}.
			</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/link"
			class="grid gap-4"
			use:enhance={() => {
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success('Salesman di-link ke user.');
						open = false;
						const url = new URL(pageState.url);
						url.searchParams.set('focus', String((result.data as { focusId?: string })?.focusId ?? ''));
						url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="userName" value={target?.userName ?? ''} />
			<input type="hidden" name="salesmanId" value={salesmanId} />
			<div class="grid gap-1.5">
				<Label for="ls-pick">Salesman *</Label>
				<Select.Root type="single" value={salesmanId} onValueChange={(v) => (salesmanId = v)}>
					<Select.Trigger id="ls-pick" class="w-full">
						{data.salesmen.find((o) => o.value === salesmanId)?.label ?? 'Pilih salesman…'}
					</Select.Trigger>
					<Select.Content>
						{#each data.salesmen as o (o.value)}
							<Select.Item value={o.value} label={o.label} />
						{:else}
							<div class="px-2 py-1.5 text-sm text-muted-foreground">Semua salesman aktif sudah di-link.</div>
						{/each}
					</Select.Content>
				</Select.Root>
				<p class="text-xs text-muted-foreground">Daftar: salesman aktif yang belum di-link ke user lain, seperti COT.</p>
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving || !salesmanId}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
