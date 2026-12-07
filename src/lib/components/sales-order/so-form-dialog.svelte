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
	import { Textarea } from '$lib/components/ui/textarea';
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
	import SoLineDialog from './so-line-dialog.svelte';
	import { STATUS_ORDER, type Option, type SalesOrder, type SoCustomer, type SoLine, type SoLookups } from '$lib/types/sales-order';

	/**
	 * The Sales Order form (tSalesOrder1 createForm1 / editForm1): ANALISA and ORDER, and — once the
	 * order exists — its DETAIL lines. Like the old a13 action, saving a new order keeps the form
	 * open on it so items can be added straight away.
	 */
	let {
		open = $bindable(false),
		item,
		lines,
		lookups,
		ppn
	}: { open?: boolean; item: SalesOrder | null; lines: SoLine[]; lookups: SoLookups; ppn: number } = $props();

	const creating = $derived(item === null);
	let saving = $state(false);

	let f = $state({ statusOrder: 'MANUAL', divisiId: '', salesmanId: '', customerId: '', customerName: '', gudangId: '', tgl: '', pot: 0 as number | null });

	/** The old `New` rule: today, MANUAL, divisi 1, gudang G04 (the first BAIK-BJ one when absent). */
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
			statusOrder: item?.statusOrder ?? 'MANUAL',
			divisiId: item?.divisiId ?? (lookups.divisi.some((o) => o.value === '1') ? '1' : (lookups.divisi[0]?.value ?? '')),
			salesmanId: item?.salesmanId ?? '',
			customerId: item?.customerId ?? '',
			customerName: item?.customerName ?? '',
			gudangId: item?.gudangId ?? (lookups.gudang.some((o) => o.value === 'G04') ? 'G04' : (lookups.gudang[0]?.value ?? '')),
			tgl: item?.tgl ?? todayIso(),
			pot: item?.pot ?? 0
		};
	});

	const withCurrent = (opts: Option[], v: string, name = v) => (v && !opts.some((o) => o.value === v) ? [...opts, { value: v, label: `${name} (tidak ada di master)` }] : opts);
	const salesmenOfDivisi = $derived(
		withCurrent(
			lookups.salesmen.filter((o) => o.divisiId === f.divisiId),
			item && item.divisiId === f.divisiId ? f.salesmanId : '',
			item?.namaSalesman
		)
	);
	const divisiOptions = $derived(withCurrent(lookups.divisi, f.divisiId, item?.namaDivisi));
	const gudangOptions = $derived(withCurrent(lookups.gudang, f.gudangId, item?.namaGudang));

	/* --- Customer lookup (the salesman's MasterList) ----------------------------------------- */
	let custOpen = $state(false);
	let custRows = $state<SoCustomer[]>([]);
	let custLoading = $state(false);
	async function openCustomer() {
		if (!f.salesmanId) {
			toast.error('Pilih salesman dulu.');
			return;
		}
		custLoading = true;
		try {
			const res = await fetch(`/sales/so/generate/lookup?kind=customer&divisi=${encodeURIComponent(f.divisiId)}&salesman=${encodeURIComponent(f.salesmanId)}`);
			if (!res.ok) throw new Error(String(res.status));
			custRows = await res.json();
			custOpen = true;
		} catch {
			toast.error('Gagal memuat daftar customer.');
		} finally {
			custLoading = false;
		}
	}
	function pickDivisi(v: string) {
		if (v === f.divisiId) return;
		f.divisiId = v;
		f.salesmanId = '';
		f.customerId = '';
		f.customerName = '';
	}
	function pickSalesman(v: string) {
		if (v === f.salesmanId) return;
		f.salesmanId = v;
		f.customerId = '';
		f.customerName = '';
	}

	/* --- Lines ---------------------------------------------------------------------------------- */
	let lineOpen = $state(false);
	let lineEditing = $state<SoLine | null>(null);
	let removing = $state<SoLine | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();
	const sum = (k: 'qty' | 'kotor' | 'pot' | 'netto') => lines.reduce((a, l) => a + l[k], 0);
</script>

{#snippet pick(name: 'divisiId' | 'salesmanId' | 'gudangId' | 'statusOrder', label: string, options: Option[], onpick: (v: string) => void, disabled = false)}
	{@const shown = options.find((o) => o.value === f[name])?.label ?? 'Pilih…'}
	<div class="grid min-w-0 gap-1.5">
		<Label for={`so-${name}`}>{label} *</Label>
		<input type="hidden" {name} value={f[name]} />
		{#if disabled}
			<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm">{shown}</div>
		{:else}
			<Select.Root type="single" value={f[name]} onValueChange={onpick}>
				<Select.Trigger id={`so-${name}`} class="w-full min-w-0" title={shown}><span class="truncate">{shown}</span></Select.Trigger>
				<Select.Content>
					{#each options as o (o.value)}<Select.Item value={o.value} label={o.label} />{:else}<div class="px-2 py-1.5 text-sm text-muted-foreground">Tidak ada pilihan.</div>{/each}
				</Select.Content>
			</Select.Root>
		{/if}
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Sales Order' : `Sales Order ${item?.orderId && item.orderId !== '-' ? item.orderId : ''}`}</Dialog.Title>
			<Dialog.Description>
				{creating ? 'Simpan dulu header SO, lalu tambahkan item.' : `${item?.customerName} · ${formatNumber(lines.length)} item`}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/soSave"
			use:enterToNext
			class="grid min-w-0 gap-5"
			use:enhance={() => {
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const id = (result.data as { soId?: string })?.soId;
						toast.success(creating ? 'Sales order dibuat. Silakan tambah item.' : 'Sales order diperbarui.');
						const url = new URL(pageState.url);
						if (id) url.searchParams.set('so', id);
						if (creating) url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="soId" value={item?.id ?? ''} />
			<input type="hidden" name="customerId" value={f.customerId} />
			<div class="grid gap-5 lg:grid-cols-2">
				<section class="grid content-start gap-3">
					<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Analisa</h3>
					<div class="grid gap-3 sm:grid-cols-2">
						{@render pick('statusOrder', 'Status Order', STATUS_ORDER, (v) => (f.statusOrder = v), !creating)}
						{@render pick('divisiId', 'Divisi', divisiOptions, pickDivisi)}
						{@render pick('salesmanId', 'Salesman', salesmenOfDivisi, pickSalesman)}
						{@render pick('gudangId', 'Gudang', gudangOptions, (v) => (f.gudangId = v))}
						<div class="grid min-w-0 gap-1.5 sm:col-span-2">
							<Label>Customer *</Label>
							<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={custLoading} onclick={openCustomer}>
								<span class="truncate">{f.customerId ? `${f.customerName} (${f.customerId})` : 'Pilih customer dari MasterList salesman…'}</span>
								{#if custLoading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
							</Button>
						</div>
					</div>
				</section>
				<section class="grid content-start gap-3">
					<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Order</h3>
					<div class="grid gap-3 sm:grid-cols-2">
						<div class="grid min-w-0 gap-1.5">
							<Label for="so-tgl">Tanggal *</Label>
							{#if creating}
								<DateField id="so-tgl" name="tgl" bind:value={f.tgl} required />
							{:else}
								<input type="hidden" name="tgl" value={f.tgl} />
								<div class="rounded-md border bg-muted px-3 py-2 text-sm">{f.tgl.split('-').reverse().join('-')}</div>
							{/if}
						</div>
						<div class="grid min-w-0 gap-1.5">
							<Label for="so-reff">Order Reff#</Label>
							<Input id="so-reff" name="orderReff" value={item?.orderReff ?? '-'} maxlength={25} class="uppercase" />
						</div>
						<div class="grid min-w-0 gap-1.5">
							<Label>% PPN</Label>
							<div class="rounded-md border bg-muted px-3 py-2 text-right text-sm tabular-nums">{formatNumber(item?.ppn ?? ppn)}</div>
						</div>
						<div class="grid min-w-0 gap-1.5">
							<Label for="so-pot">% Pot. Tambahan</Label>
							<MaskedNumberInput id="so-pot" name="pot" bind:value={f.pot} decimals={2} maxIntegerDigits={3} class="text-right" />
						</div>
						<div class="grid min-w-0 gap-1.5 sm:col-span-2">
							<Label for="so-ket">Keterangan *</Label>
							<Textarea id="so-ket" name="keterangan" value={item?.keterangan ?? '-'} maxlength={100} rows={2} class="uppercase" />
						</div>
					</div>
				</section>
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
								<th class="px-3 py-2 text-right font-medium">Total Qty</th>
								<th class="px-3 py-2 text-right font-medium">Harga Satuan</th>
								<th class="px-3 py-2 text-right font-medium">Kotor</th>
								<th class="px-3 py-2 text-right font-medium">Potongan</th>
								<th class="px-3 py-2 text-right font-medium">Netto</th>
								<th class="px-3 py-2 text-right font-medium">Saldo Gudang</th>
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
												<td class="px-3 py-1.5 font-medium">{l.produkId}</td>
												<td class="max-w-[320px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.hrg)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.kotor)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.pot)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.netto)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.sisaStokAkhir)}</td>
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
								<tr><td colspan="8" class="px-3 py-6 text-center text-muted-foreground">Belum ada item. Klik Tambah Item.</td></tr>
							{/each}
						</tbody>
						{#if lines.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="2">Total</td>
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
		{ key: 'customerAddress', label: 'Alamat' },
		{ key: 'tipeHarga', label: 'Tipe Harga' }
	]}
	onSelect={(r) => {
		if (r) {
			f.customerId = r.customerId;
			f.customerName = r.customerName;
		}
	}}
/>

{#if item}
	<SoLineDialog bind:open={lineOpen} soId={item.id} line={lineEditing} />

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
		<input type="hidden" name="soId" value={item.id} />
		<input type="hidden" name="lineId" value={removing?.id ?? ''} />
	</form>

	<ConfirmDialog
		bind:open={confirmOpen}
		title="Hapus item?"
		description={removing ? `${removing.produkId} — ${removing.namaProduk} dihapus dari sales order ini.` : ''}
		confirmLabel="Hapus"
		cancelLabel="Batal"
		loading={removeLoading}
		onConfirm={() => removeForm?.requestSubmit()}
	/>
{/if}
