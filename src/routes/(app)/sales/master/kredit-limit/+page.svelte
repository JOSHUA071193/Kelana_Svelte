<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Eye from '@lucide/svelte/icons/eye';
	import Pencil from '@lucide/svelte/icons/pencil';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { formatNumber } from '$lib/format';
	import type { KreditLimitRow } from '$lib/server/repositories/kredit-limit';

	let { data } = $props();

	const yesNo = [
		{ value: 'yes', label: 'Ya' },
		{ value: 'no', label: 'Tidak' }
	];

	/** mKreditLimit2 grid1 (its hidden MemberID left out; Prinsipal# is the popup's title). */
	const columns: DataTableColumn[] = [
		{ key: 'customerId', label: 'Customer#', sortable: true, filter: 'text', hideable: false },
		{ key: 'customerName', label: 'Customer Name', sortable: true, filter: 'text' },
		{ key: 'kreditLimit', label: 'KL Rp.', sortable: true, filter: 'text', type: 'number', align: 'right' },
		{ key: 'kontrolKreditLimit', label: 'KKL ?', align: 'center', filter: 'select', filterOptions: yesNo },
		{ key: 'totalKreditLimit', label: 'TKL Rp.', sortable: true, filter: 'text', type: 'number', align: 'right' }
	];

	const current = $derived(data.prinsipal.find((p) => p.prinsipalId === data.prinsipalId));
	const grandTotal = $derived(data.prinsipal.reduce((a, p) => a + p.totalKreditLimit, 0));

	/** Picking a principal reloads its Kredit Limit grid (and resets that grid's paging). */
	function pick(id: string) {
		const url = new URL(pageState.url);
		url.searchParams.set('prinsipal', id);
		for (const k of [...url.searchParams.keys()]) if (k.startsWith('kl_')) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}

	let switching = $state(false);
	async function withPrinsipal(id: string, then: () => void) {
		if (data.prinsipalId !== id) {
			switching = true;
			await pick(id);
			switching = false;
		}
		then();
	}

	let viewOpen = $state(false);
	function openView(id: string) {
		viewOpen = true;
		withPrinsipal(id, () => {});
	}

	/* --- Refresh Kredit Limit --------------------------------------------------------------- */
	let refreshForm = $state<HTMLFormElement>();
	let refreshing = $state(false);
	// tick(): let the hidden prinsipalId input pick up the newly selected principal first.
	const refresh = (id: string) => withPrinsipal(id, () => tick().then(() => refreshForm?.requestSubmit()));

	/* --- Edit KL ---------------------------------------------------------------------------- */
	let picked = $state<string | null>(null);
	let editing = $state<KreditLimitRow | null>(null);
	let editOpen = $state(false);
	let saving = $state(false);
	let amount = $state<number | null>(0);
	function openEdit(item: KreditLimitRow) {
		picked = item.id;
		editing = item;
		amount = item.kreditLimit;
		editOpen = true;
	}
</script>

<svelte:head>
	<title>Kredit Limit - Prinsipal — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Kredit Limit - Prinsipal" />

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<section class="mt-4 min-w-0 max-w-4xl">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Prinsipal <span class="text-muted-foreground">({formatNumber(data.prinsipal.length)})</span>
	</h2>
	<div class="overflow-auto rounded-md border">
		<table class="w-full text-sm">
			<thead class="bg-background">
				<tr class="border-b text-left text-muted-foreground">
					<th class="w-12 px-3 py-2 text-right font-medium">No.</th>
					<th class="px-3 py-2 font-medium">Prinsipal ID#</th>
					<th class="px-3 py-2 font-medium">Nama Prinsipal</th>
					<th class="px-3 py-2 text-right font-medium">Total Kredit Limit Rp.</th>
				</tr>
			</thead>
			<tbody>
				{#each data.prinsipal as p, i (p.prinsipalId)}
					<ContextMenu.Root>
						<ContextMenu.Trigger>
							{#snippet child({ props })}
								<tr
									{...props}
									onclick={() => pick(p.prinsipalId)}
									ondblclick={() => openView(p.prinsipalId)}
									class={['cursor-default border-b hover:bg-muted/50', data.prinsipalId === p.prinsipalId && 'bg-muted font-medium']}
								>
									<td class="px-3 py-2 text-right text-muted-foreground tabular-nums">{i + 1}</td>
									<td class="px-3 py-2">{p.prinsipalId}</td>
									<td class="px-3 py-2">{p.namaPrinsipal}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(p.totalKreditLimit)}</td>
								</tr>
							{/snippet}
						</ContextMenu.Trigger>
						<ContextMenu.Content>
							<ContextMenu.Item onSelect={() => openView(p.prinsipalId)}><Eye /> View Kredit Limit</ContextMenu.Item>
							<ContextMenu.Item onSelect={() => refresh(p.prinsipalId)}><RefreshCw /> Refresh Kredit Limit</ContextMenu.Item>
						</ContextMenu.Content>
					</ContextMenu.Root>
				{:else}
					<tr><td colspan="4" class="px-3 py-6 text-center text-muted-foreground">Tidak ada prinsipal aktif.</td></tr>
				{/each}
			</tbody>
			{#if data.prinsipal.length}
				<tfoot>
					<tr class="bg-muted/40 font-medium">
						<td class="px-3 py-2" colspan="2">Total</td>
						<td class="px-3 py-2 text-muted-foreground">{formatNumber(data.prinsipal.length)} prinsipal</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(grandTotal)}</td>
					</tr>
				</tfoot>
			{/if}
		</table>
	</div>
	<p class="mt-2 text-xs text-muted-foreground">
		Klik kanan prinsipal → <strong>View Kredit Limit</strong> (atau klik dua kali) untuk kredit limit per customer;
		<strong>Refresh Kredit Limit</strong> menambahkan customer aktif yang belum punya baris (nilai 0).
	</p>
</section>

<Dialog.Root bind:open={viewOpen}>
	<Dialog.Content class="grid-cols-1 sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header class="pr-8">
			<Dialog.Title>
				Kredit Limit
				{#if current}<span class="font-normal text-muted-foreground">— {current.namaPrinsipal} ({current.prinsipalId})</span>{/if}
			</Dialog.Title>
			<Dialog.Description>
				{formatNumber(data.result.total)} customer · Total KL Rp. {formatNumber(data.result.sumKreditLimit)} · Total TKL Rp. {formatNumber(data.result.sumTotalKreditLimit)}
			</Dialog.Description>
		</Dialog.Header>
		{#if data.prinsipalId}
			<div class="flex flex-wrap gap-2">
				<Button size="sm" variant="outline" disabled={refreshing} onclick={() => refreshForm?.requestSubmit()}>
					{#if refreshing}<LoaderCircle class="animate-spin" />{:else}<RefreshCw />{/if}
					Refresh Kredit Limit
				</Button>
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
					paramPrefix="kl_"
					pageSizes={[15, 30, 50, 100]}
					searchPlaceholder="Cari customer# atau nama..."
				>
					{#snippet row(item: KreditLimitRow)}
						<ContextMenu.Root>
							<ContextMenu.Trigger>
								{#snippet child({ props })}
									<TableRow
										{...props}
										onclick={() => (picked = item.id)}
										ondblclick={() => openEdit(item)}
										data-state={picked === item.id ? 'selected' : undefined}
										class="cursor-default"
									>
										<TableCell class="font-medium">{item.customerId}</TableCell>
										<TableCell class="max-w-[360px] truncate" title={item.customerName}>{item.customerName}</TableCell>
										<TableCell class="text-right tabular-nums">{formatNumber(item.kreditLimit)}</TableCell>
										<TableCell class="text-center"><Checkbox checked={item.kontrolKreditLimit} disabled aria-label="KKL" /></TableCell>
										<TableCell class="text-right tabular-nums">{formatNumber(item.totalKreditLimit)}</TableCell>
									</TableRow>
								{/snippet}
							</ContextMenu.Trigger>
							<ContextMenu.Content>
								<ContextMenu.Item onSelect={() => openEdit(item)}><Pencil /> Edit</ContextMenu.Item>
							</ContextMenu.Content>
						</ContextMenu.Root>
					{/snippet}
				</DataTable>
			{/if}
		</div>
		<p class="text-xs text-muted-foreground">KKL = Kontrol Kredit Limit, TKL = Total Kredit Limit customer. Klik kanan (atau klik dua kali) customer → Edit KL Rp.</p>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={editOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Edit Kredit Limit</Dialog.Title>
			<Dialog.Description>
				{editing?.customerId} — {editing?.customerName}<br />
				Prinsipal {current?.namaPrinsipal} ({editing?.prinsipalId}) · KKL {editing?.kontrolKreditLimit ? 'Ya' : 'Tidak'} · TKL Rp. {formatNumber(editing?.totalKreditLimit ?? 0)}
			</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/save"
			class="grid gap-4"
			use:enhance={() => {
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success('Kredit limit diperbarui.');
						editOpen = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={editing?.id ?? ''} />
			<input type="hidden" name="prinsipalId" value={data.prinsipalId} />
			<div class="grid gap-1.5">
				<Label for="kl-amount">KL Rp. *</Label>
				<MaskedNumberInput id="kl-amount" name="kreditLimit" bind:value={amount} decimals={0} maxIntegerDigits={16} class="text-right" />
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (editOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<form
	bind:this={refreshForm}
	method="POST"
	action="?/refresh"
	class="hidden"
	use:enhance={() => {
		refreshing = true;
		return async ({ result }) => {
			refreshing = false;
			if (result.type === 'success') {
				const added = (result.data as { added?: number })?.added ?? 0;
				toast.success(`Refresh Kredit Limit selesai: ${formatNumber(added)} customer ditambahkan.`);
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="prinsipalId" value={data.prinsipalId} />
</form>
