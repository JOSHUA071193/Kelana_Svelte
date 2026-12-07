<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import DateField from '$lib/components/shared/date-field.svelte';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { formatNumber } from '$lib/format';
	import { todayIso } from '$lib/field-format';
	import ReturLineDialog from './retur-line-dialog.svelte';
	import type { Option, Retur, ReturCustomer, ReturLine, ReturLookups, ReturSo } from '$lib/types/retur';

	/**
	 * The retur form (tSalesRetur1 createForm1 / editForm1) and — once saved — its items (old a13:
	 * the form stays open on the new retur). Divisi, salesman, customer and sales order are fixed
	 * after the first save, as on the old edit form.
	 */
	let { open = $bindable(false), item, lines, lookups }: { open?: boolean; item: Retur | null; lines: ReturLine[]; lookups: ReturLookups } = $props();

	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({
		divisiId: '',
		salesmanId: '',
		customerId: '',
		customerName: '',
		salesOrderId1: '',
		orderReff: '-',
		currId: 'RP',
		tgl: '',
		ppn: 0 as number | null,
		pot: 0 as number | null
	});
	let seededFor = $state<string | null | undefined>(undefined);
	$effect(() => {
		if (!open) {
			seededFor = undefined;
			return;
		}
		const key = item?.id ?? null;
		if (seededFor === key) return;
		seededFor = key;
		f = {
			// The old `New` rule: the member's first divisi, today, the member's PPN.
			divisiId: item?.divisiId ?? lookups.divisi[0]?.value ?? '',
			salesmanId: item?.salesmanId ?? '',
			customerId: item?.customerId ?? '',
			customerName: item?.customerName ?? '',
			salesOrderId1: item?.salesOrderId1 ?? '',
			orderReff: item?.orderReff ?? '-',
			currId: item?.currId ?? 'RP',
			tgl: item?.tgl ?? todayIso(),
			ppn: item?.ppn ?? lookups.ppn,
			pot: item?.pot ?? 0
		};
	});

	/* --- Lookups ------------------------------------------------------------------------------ */
	let custOpen = $state(false);
	let custRows = $state<ReturCustomer[]>([]);
	let soOpen = $state(false);
	let soRows = $state<ReturSo[]>([]);
	let busyLookup = $state<'' | 'customer' | 'so'>('');
	async function fetchRows<T>(url: string, what: string): Promise<T[] | null> {
		try {
			const res = await fetch(url);
			if (!res.ok) throw new Error(String(res.status));
			return await res.json();
		} catch {
			toast.error(`Gagal memuat daftar ${what}.`);
			return null;
		}
	}
	async function openCustomer() {
		busyLookup = 'customer';
		if (custRows.length === 0) custRows = (await fetchRows<ReturCustomer>('/sales/retur/lookup?kind=customer', 'customer')) ?? [];
		busyLookup = '';
		custOpen = custRows.length > 0;
	}
	async function openSo() {
		if (!f.customerId) {
			toast.error('Pilih customer dulu.');
			return;
		}
		busyLookup = 'so';
		const rows = await fetchRows<ReturSo>(`/sales/retur/lookup?kind=so&customer=${encodeURIComponent(f.customerId)}`, 'sales order');
		busyLookup = '';
		if (!rows) return;
		soRows = rows.map((r) => ({ ...r, tgl: r.tgl.split('-').reverse().join('-') }));
		if (soRows.length === 0) toast.info('Customer ini belum punya sales order yang selesai.');
		else soOpen = true;
	}

	/* --- Items -------------------------------------------------------------------------------- */
	let lineOpen = $state(false);
	let lineEditing = $state<ReturLine | null>(null);
	let removing = $state<ReturLine | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();
	const sum = (k: 'qty' | 'kotor' | 'pot' | 'netto') => lines.reduce((a, l) => a + l[k], 0);
	const labelOf = (opts: Option[], v: string, fallback = '') => opts.find((o) => o.value === v)?.label ?? (fallback || v);
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

{#snippet pick(name: 'divisiId' | 'salesmanId', label: string, options: Option[])}
	{@const shown = labelOf(options, f[name]) || 'Pilih…'}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label} *</Label>
		<input type="hidden" {name} value={f[name]} />
		<Select.Root type="single" value={f[name]} onValueChange={(v) => (f[name] = v)}>
			<Select.Trigger class="w-full min-w-0" title={shown}><span class="truncate">{shown}</span></Select.Trigger>
			<Select.Content>
				{#each options as o (o.value)}<Select.Item value={o.value} label={o.label} />{:else}<div class="px-2 py-1.5 text-sm text-muted-foreground">Tidak ada pilihan.</div>{/each}
			</Select.Content>
		</Select.Root>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Retur Penjualan' : `Retur Penjualan — ${item?.customerName}`}</Dialog.Title>
			<Dialog.Description>{creating ? 'Simpan dulu header retur, lalu tambahkan item.' : `SO ${item?.orderReff} · ${formatNumber(lines.length)} item`}</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/returSave"
			use:enterToNext
			class="grid min-w-0 gap-5"
			use:enhance={({ cancel }) => {
				if (creating && (!f.customerId || !f.salesOrderId1)) {
					toast.error(!f.customerId ? 'Customer wajib dipilih.' : 'Sales Order wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const id = (result.data as { sjId?: string })?.sjId;
						toast.success(creating ? 'Retur dibuat. Silakan tambah item.' : 'Retur diperbarui.');
						const url = new URL(pageState.url);
						if (id) url.searchParams.set('sj', id);
						if (creating) url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="sjId" value={item?.id ?? ''} />
			<input type="hidden" name="customerId" value={f.customerId} />
			<input type="hidden" name="salesOrderId1" value={f.salesOrderId1} />
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{#if creating}
					{@render pick('divisiId', 'Divisi ID#', lookups.divisi)}
					{@render pick('salesmanId', 'Salesman ID#', lookups.salesmen)}
					<div class="grid min-w-0 gap-1.5">
						<Label>Customer ID# *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busyLookup !== ''} onclick={openCustomer}>
							<span class="truncate">{f.customerId ? `${f.customerName} (${f.customerId})` : 'Pilih customer…'}</span>
							{#if busyLookup === 'customer'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label>Sales Order# *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busyLookup !== ''} onclick={openSo}>
							<span class="truncate">{f.salesOrderId1 ? f.orderReff : 'Pilih sales order customer…'}</span>
							{#if busyLookup === 'so'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
				{:else}
					{@render staticField('Divisi', item?.namaDivisi || item?.divisiId || '')}
					{@render staticField('Salesman', item ? `${item.namaSalesman} (${item.salesmanId})` : '')}
					{@render staticField('Customer', item ? `${item.customerName} (${item.customerId})` : '')}
					{@render staticField('Sales Order#', item?.orderReff ?? '')}
				{/if}
				{@render staticField('Curr. ID#', f.currId)}
				<div class="grid min-w-0 gap-1.5">
					<Label for="rt-tgl">Tanggal *</Label>
					<DateField id="rt-tgl" name="tgl" bind:value={f.tgl} required />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="rt-ppn">% PPN *</Label>
					<MaskedNumberInput id="rt-ppn" name="ppn" bind:value={f.ppn} decimals={2} maxIntegerDigits={3} class="text-right" />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="rt-pot">% Pot</Label>
					<MaskedNumberInput id="rt-pot" name="pot" bind:value={f.pot} decimals={2} maxIntegerDigits={3} class="text-right" />
				</div>
				<div class="grid min-w-0 gap-1.5 sm:col-span-2 lg:col-span-3">
					<Label for="rt-ket">Keterangan *</Label>
					<Input id="rt-ket" name="keterangan" value={item?.keterangan ?? '-'} maxlength={100} class="uppercase" />
				</div>
			</div>
			<div class="flex justify-end gap-2">
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={saving}>{creating ? 'Batal' : 'Tutup'}</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					{creating ? 'Simpan & Tambah Item' : 'Simpan Header'}
				</Button>
			</div>
		</form>

		{#if item}
			<section class="grid min-w-0 gap-3">
				<div class="flex items-center justify-between gap-2 border-b pb-1.5">
					<h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Detail ({formatNumber(lines.length)})</h3>
					<Button
						size="sm"
						onclick={() => {
							lineEditing = null;
							lineOpen = true;
						}}><Plus /> Tambah Item</Button
					>
				</div>
				<div class="max-h-[40vh] overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead class="sticky top-0 bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Produk ID#</th>
								<th class="px-3 py-2 font-medium">Nama Produk</th>
								<th class="px-3 py-2 text-right font-medium">Harga Terbesar</th>
								<th class="px-3 py-2 font-medium">Sat. Besar</th>
								<th class="px-3 py-2 text-right font-medium">Isi Besar</th>
								<th class="px-3 py-2 font-medium">Sat. Kecil</th>
								<th class="px-3 py-2 text-right font-medium">Total Qty</th>
								<th class="px-3 py-2 text-right font-medium">Harga Satuan</th>
								<th class="px-3 py-2 text-right font-medium">Total Kotor</th>
								<th class="px-3 py-2 text-right font-medium">Total Potongan</th>
								<th class="px-3 py-2 text-right font-medium">Total Netto</th>
								<th class="px-3 py-2 font-medium">Masuk Gudang#</th>
							</tr>
						</thead>
						<tbody>
							{#each lines as l (l.id)}
								<ContextMenu.Root>
									<ContextMenu.Trigger>
										{#snippet child({ props })}
											<tr
												{...props}
												ondblclick={() => {
													lineEditing = l;
													lineOpen = true;
												}}
												class="cursor-default border-b last:border-0 hover:bg-muted/50"
											>
												<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.produkId}</td>
												<td class="max-w-[280px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.hrgBesar)}</td>
												<td class="px-3 py-1.5">{l.satBesar}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.isiBesar)}</td>
												<td class="px-3 py-1.5">{l.satKecil}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.hrg)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.kotor)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.netto)}</td>
												<td class="px-3 py-1.5 whitespace-nowrap">{l.gudangId}</td>
											</tr>
										{/snippet}
									</ContextMenu.Trigger>
									<ContextMenu.Content>
										<ContextMenu.Item
											onSelect={() => {
												lineEditing = l;
												lineOpen = true;
											}}><Pencil /> Edit</ContextMenu.Item
										>
										<ContextMenu.Item
											class="text-destructive"
											onSelect={() => {
												removing = l;
												confirmOpen = true;
											}}><Trash /> Delete</ContextMenu.Item
										>
									</ContextMenu.Content>
								</ContextMenu.Root>
							{:else}
								<tr><td colspan="12" class="px-3 py-6 text-center text-muted-foreground">Belum ada item. Klik Tambah Item.</td></tr>
							{/each}
						</tbody>
						{#if lines.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="6">Total</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('qty'))}</td>
									<td></td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('kotor'))}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('pot'))}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('netto'))}</td>
									<td></td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>
				<p class="text-xs text-muted-foreground">Klik kanan (atau klik dua kali) item → Edit / Delete.</p>
			</section>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<LookupPickerDialog
	bind:open={custOpen}
	title="Pilih Customer"
	rows={custRows}
	keyField="customerId"
	selectedKey={f.customerId}
	allowClear={false}
	columns={[
		{ key: 'customerId', label: 'Customer ID' },
		{ key: 'customerName', label: 'Nama Customer' },
		{ key: 'tipeHarga', label: 'Tipe Harga' }
	]}
	onSelect={(r) => {
		if (!r) return;
		if (r.customerId !== f.customerId) {
			f.salesOrderId1 = '';
			f.orderReff = '-';
			f.currId = 'RP';
		}
		f.customerId = r.customerId;
		f.customerName = r.customerName;
	}}
/>

<LookupPickerDialog
	bind:open={soOpen}
	title="Pilih Sales Order"
	rows={soRows}
	keyField="salesOrderId1"
	selectedKey={f.salesOrderId1}
	allowClear={false}
	columns={[
		{ key: 'orderId', label: 'Order ID' },
		{ key: 'tgl', label: 'Tanggal' },
		{ key: 'namaSalesman', label: 'Salesman' },
		{ key: 'currId', label: 'Curr' },
		{ key: 'total', label: 'Total Netto', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.salesOrderId1 = r.salesOrderId1;
		f.orderReff = r.orderId;
		f.currId = r.currId;
	}}
/>

{#if item}
	<ReturLineDialog bind:open={lineOpen} sjId={item.id} line={lineEditing} gudang={lookups.gudang} />

	<form
		bind:this={removeForm}
		method="POST"
		action="?/lineDelete"
		class="hidden"
		use:enhance={() => {
			removeLoading = true;
			return async ({ result }) => {
				removeLoading = false;
				confirmOpen = false;
				if (result.type === 'success') {
					toast.success('Item dihapus.');
					await invalidateAll();
				} else if (result.type === 'failure') {
					toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
				}
			};
		}}
	>
		<input type="hidden" name="sjId" value={item.id} />
		<input type="hidden" name="lineId" value={removing?.id ?? ''} />
	</form>

	<ConfirmDialog
		bind:open={confirmOpen}
		title="Hapus item?"
		description={removing ? `${removing.produkId} — ${removing.namaProduk} dihapus dari retur ini.` : ''}
		confirmLabel="Hapus"
		cancelLabel="Batal"
		loading={removeLoading}
		onConfirm={() => removeForm?.requestSubmit()}
	/>
{/if}
