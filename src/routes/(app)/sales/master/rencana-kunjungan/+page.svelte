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
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { toast } from '$lib/components/ui/sonner';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Eye from '@lucide/svelte/icons/eye';
	import CalendarPlus from '@lucide/svelte/icons/calendar-plus';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { formatNumber } from '$lib/format';
	import { HARI, type PlanCandidate, type PlanRow } from '$lib/types/rencana-kunjungan';

	let { data } = $props();

	/** mRencanaKunjunganSalesman2 grid1 plus the Kota / Area Sales of the daily grid (5). */
	const columns: DataTableColumn[] = [
		{ key: 'namaHari', label: 'Nama Hari', sortable: true, filter: 'select', filterOptions: HARI.map((h) => ({ value: h.label, label: h.label })), groupable: true },
		{ key: 'customerId', label: 'Customer#', sortable: true, filter: 'text', hideable: false },
		{ key: 'customerName', label: 'Customer Name', sortable: true, filter: 'text' },
		{ key: 'kota', label: 'Kota', sortable: true, filter: 'text', groupable: true },
		{ key: 'areaSales', label: 'Area Sales', sortable: true, filter: 'text', groupable: true }
	];

	const current = $derived(data.salesmen.find((m) => m.salesmanId === data.salesmanId));
	const hariLabel = (v: number | null) => HARI.find((h) => h.value === v)?.label ?? '';
	const totalOf = (perHari: Record<number, number>) => Object.values(perHari).reduce((a, n) => a + n, 0);
	const titleCase = (v: string) => v.charAt(0) + v.slice(1).toLowerCase();

	/** Picking a salesman (or a day) reloads the plan grid and resets its paging. */
	function go(params: Record<string, string | null>) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		for (const k of [...url.searchParams.keys()]) if (k.startsWith('rk_')) url.searchParams.delete(k);
		return goto(url, { keepFocus: true, noScroll: true });
	}

	let switching = $state(false);
	async function withSalesman(id: string, hari: number | null, then: () => void) {
		if (data.salesmanId !== id || data.hari !== hari) {
			switching = true;
			await go({ salesman: id, hari: hari ? String(hari) : null });
			switching = false;
		}
		then();
	}

	let viewOpen = $state(false);
	function openView(id: string, hari: number | null = null) {
		viewOpen = true;
		withSalesman(id, hari, () => {});
	}

	/* --- "+ Hari …": tick the MasterList customers to plan on that day ---------------------- */
	let addOpen = $state(false);
	let addHari = $state<number>(2);
	let addLoading = $state(false);
	let addSaving = $state(false);
	let candidates = $state<PlanCandidate[]>([]);
	let ticked = $state<Set<string>>(new Set());
	let addSearch = $state('');

	const shown = $derived.by(() => {
		const q = addSearch.trim().toLowerCase();
		if (!q) return candidates;
		return candidates.filter((c) => [c.customerId, c.customerName, c.kota, c.areaSales].some((v) => v.toLowerCase().includes(q)));
	});
	const allShownTicked = $derived(shown.length > 0 && shown.every((c) => ticked.has(c.customerId)));

	async function openAdd(salesmanId: string, hari: number) {
		addHari = hari;
		addOpen = true;
		addLoading = true;
		addSearch = '';
		ticked = new Set();
		try {
			const res = await fetch(`${pageState.url.pathname}/kandidat?salesman=${encodeURIComponent(salesmanId)}&hari=${hari}`);
			if (!res.ok) throw new Error(String(res.status));
			candidates = await res.json();
		} catch {
			toast.error('Gagal memuat daftar customer.');
			candidates = [];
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

	/* --- Delete ------------------------------------------------------------------------------ */
	let picked = $state<string | null>(null);
	let removing = $state<PlanRow | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();
</script>

<svelte:head>
	<title>Rencana Kunjungan Salesman — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Rencana Kunjungan Salesman" />

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<section class="mt-4 min-w-0">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Salesman <span class="text-muted-foreground">({formatNumber(data.salesmen.length)})</span>
	</h2>
	<div class="max-h-[60vh] overflow-auto rounded-md border">
		<table class="w-full text-sm">
			<thead class="sticky top-0 bg-background">
				<tr class="border-b text-left text-muted-foreground">
					<th class="px-3 py-2 font-medium">Salesman#</th>
					<th class="px-3 py-2 font-medium">Nama Salesman</th>
					{#each HARI as h (h.value)}
						<th class="px-2 py-2 text-right font-medium">{titleCase(h.label).slice(0, 3)}</th>
					{/each}
					<th class="px-3 py-2 text-right font-medium">Total</th>
				</tr>
			</thead>
			<tbody>
				{#each data.salesmen as m (m.salesmanId)}
					<ContextMenu.Root>
						<ContextMenu.Trigger>
							{#snippet child({ props })}
								<tr
									{...props}
									onclick={() => go({ salesman: m.salesmanId, hari: null })}
									ondblclick={() => openView(m.salesmanId)}
									class={['cursor-default border-b last:border-0 hover:bg-muted/50', data.salesmanId === m.salesmanId && 'bg-muted font-medium']}
								>
									<td class="px-3 py-2">{m.salesmanId}</td>
									<td class="px-3 py-2">{m.namaSalesman}</td>
									{#each HARI as h (h.value)}
										<td class="px-2 py-2 text-right tabular-nums {m.perHari[h.value] ? '' : 'text-muted-foreground/50'}">{formatNumber(m.perHari[h.value] ?? 0)}</td>
									{/each}
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(totalOf(m.perHari))}</td>
								</tr>
							{/snippet}
						</ContextMenu.Trigger>
						<ContextMenu.Content>
							<ContextMenu.Item onSelect={() => openView(m.salesmanId)}><Eye /> View Rencana Kunjungan</ContextMenu.Item>
							<ContextMenu.Separator />
							{#each HARI as h (h.value)}
								<ContextMenu.Item onSelect={() => withSalesman(m.salesmanId, h.value, () => openAdd(m.salesmanId, h.value))}>
									<CalendarPlus /> + Hari {titleCase(h.label)}
								</ContextMenu.Item>
							{/each}
						</ContextMenu.Content>
					</ContextMenu.Root>
				{:else}
					<tr><td colspan={HARI.length + 3} class="px-3 py-6 text-center text-muted-foreground">Tidak ada salesman.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="mt-2 text-xs text-muted-foreground">
		Angka per hari = jumlah customer yang direncanakan. Klik kanan salesman → <strong>View Rencana Kunjungan</strong> (atau klik dua kali),
		atau <strong>+ Hari Senin … Sabtu</strong> untuk memilih customer dari MasterList-nya.
	</p>
</section>

<Dialog.Root bind:open={viewOpen}>
	<Dialog.Content class="grid-cols-1 sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header class="pr-8">
			<Dialog.Title>
				Rencana Kunjungan
				{#if current}<span class="font-normal text-muted-foreground">— {current.namaSalesman} ({current.salesmanId})</span>{/if}
			</Dialog.Title>
			<Dialog.Description>
				{formatNumber(data.result.total)} kunjungan{data.hari ? ` hari ${titleCase(hariLabel(data.hari))}` : ' (semua hari)'}.
			</Dialog.Description>
		</Dialog.Header>
		{#if current}
			<div class="flex flex-wrap items-center gap-2">
				<Button size="sm" variant={data.hari === null ? 'default' : 'outline'} onclick={() => withSalesman(current.salesmanId, null, () => {})}>
					Semua ({formatNumber(totalOf(current.perHari))})
				</Button>
				{#each HARI as h (h.value)}
					<Button size="sm" variant={data.hari === h.value ? 'default' : 'outline'} onclick={() => withSalesman(current.salesmanId, h.value, () => {})}>
						{titleCase(h.label)} ({formatNumber(current.perHari[h.value] ?? 0)})
					</Button>
				{/each}
				{#if data.hari}
					<Button size="sm" class="ml-auto" onclick={() => openAdd(current.salesmanId, data.hari ?? 2)}>
						<CalendarPlus /> + Hari {titleCase(hariLabel(data.hari))}
					</Button>
				{/if}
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
					paramPrefix="rk_"
					pageSizes={[15, 30, 50, 100]}
					searchPlaceholder="Cari customer, kota, area..."
				>
					{#snippet row(item: PlanRow)}
						<ContextMenu.Root>
							<ContextMenu.Trigger>
								{#snippet child({ props })}
									<TableRow {...props} onclick={() => (picked = item.id)} data-state={picked === item.id ? 'selected' : undefined} class="cursor-default">
										<TableCell>{item.namaHari}</TableCell>
										<TableCell class="font-medium">{item.customerId}</TableCell>
										<TableCell class="max-w-[360px] truncate" title={item.customerName}>{item.customerName}</TableCell>
										<TableCell>{item.kota}</TableCell>
										<TableCell>{item.areaSales}</TableCell>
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
		<p class="text-xs text-muted-foreground">Pilih hari lalu <strong>+ Hari …</strong> untuk menambah customer. Klik kanan kunjungan → Delete.</p>
	</Dialog.Content>
</Dialog.Root>

<!-- + Hari … (the old Entry_RencanaKunjunganBySalessman: MasterList Customer → Proses Rencana) -->
<Dialog.Root bind:open={addOpen}>
	<Dialog.Content class="max-h-[90vh] sm:max-w-4xl">
		<Dialog.Header>
			<Dialog.Title>+ Hari {titleCase(hariLabel(addHari))} — {current?.namaSalesman} ({data.salesmanId})</Dialog.Title>
			<Dialog.Description>MasterList customer salesman ini yang belum direncanakan hari {titleCase(hariLabel(addHari))}. Centang lalu Proses Rencana.</Dialog.Description>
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
						toast.success(`${formatNumber(r.added ?? 0)} customer direncanakan.` + (r.skipped ? ` ${r.skipped} dilewati.` : ''));
						addOpen = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="salesmanId" value={data.salesmanId} />
			<input type="hidden" name="hari" value={addHari} />
			{#each [...ticked] as id (id)}<input type="hidden" name="customerId" value={id} />{/each}

			<div class="flex flex-wrap items-center gap-3">
				<Input bind:value={addSearch} placeholder="Cari ID, nama, kota, area..." class="max-w-sm" />
				<span class="text-sm text-muted-foreground">{formatNumber(ticked.size)} dicentang · {formatNumber(shown.length)} tampil dari {formatNumber(candidates.length)}</span>
			</div>
			<div class="max-h-[55vh] overflow-auto rounded-md border">
				{#if addLoading}
					<div class="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><LoaderCircle class="size-4 animate-spin" /> Memuat…</div>
				{:else}
					<table class="w-full text-sm">
						<thead class="sticky top-0 bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="w-10 px-3 py-2"><Checkbox checked={allShownTicked} onCheckedChange={(v) => toggleShown(v === true)} aria-label="Centang semua yang tampil" /></th>
								<th class="px-3 py-2 font-medium">Customer#</th>
								<th class="px-3 py-2 font-medium">Customer Name</th>
								<th class="px-3 py-2 font-medium">Kota</th>
								<th class="px-3 py-2 font-medium">Area Sales</th>
							</tr>
						</thead>
						<tbody>
							{#each shown as c (c.customerId)}
								<tr class="cursor-default border-b last:border-0 hover:bg-muted/50" onclick={() => toggle(c.customerId, !ticked.has(c.customerId))}>
									<td class="px-3 py-1.5"><Checkbox checked={ticked.has(c.customerId)} onclick={(e) => e.stopPropagation()} onCheckedChange={(v) => toggle(c.customerId, v === true)} /></td>
									<td class="px-3 py-1.5 font-medium">{c.customerId}</td>
									<td class="px-3 py-1.5">{c.customerName}</td>
									<td class="px-3 py-1.5">{c.kota}</td>
									<td class="px-3 py-1.5">{c.areaSales}</td>
								</tr>
							{:else}
								<tr>
									<td colspan="5" class="px-3 py-6 text-center text-muted-foreground">
										Tidak ada customer yang bisa ditambahkan (MasterList kosong atau semua sudah direncanakan hari ini).
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (addOpen = false)} disabled={addSaving}>Kembali</Button>
				<Button type="submit" disabled={addSaving || ticked.size === 0}>
					{#if addSaving}<LoaderCircle class="animate-spin" />{/if}
					Proses Rencana ({formatNumber(ticked.size)})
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
				toast.success('Kunjungan dihapus.');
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
	title="Yakin mau dihapuskan?"
	description={removing ? `${removing.namaHari}: ${removing.customerId} — ${removing.customerName} dihapus dari rencana kunjungan ${current?.namaSalesman ?? ''}.` : ''}
	confirmLabel="Hapus"
	cancelLabel="Batal"
	loading={removeLoading}
	onConfirm={() => removeForm?.requestSubmit()}
/>
