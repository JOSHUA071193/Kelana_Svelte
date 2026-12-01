<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import DateField from '$lib/components/shared/date-field.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { formatNumber } from '$lib/format';
	import { todayIso } from '$lib/field-format';
	import PinkLineDialog from './pink-line-dialog.svelte';
	import { JENIS, jenisLabel, type PinkLine, type PinkLookups, type PoPink } from '$lib/types/po-pink';

	/**
	 * The PO Pink form (tPraPurchaseOrder1 createForm1 / editForm1) and — once saved — its items.
	 * Jenis P.O. and Prinsipal are fixed after the first save, as on the old edit form.
	 */
	let { open = $bindable(false), item, lines, lookups }: { open?: boolean; item: PoPink | null; lines: PinkLine[]; lookups: PinkLookups } = $props();

	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({ tanggal: '', jenisTransaksi: 'Stok', prinsipalId: '', customerId: '', customerName: '' });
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
			tanggal: item?.tanggal ?? todayIso(),
			jenisTransaksi: item?.jenisTransaksi ?? 'Stok',
			prinsipalId: item?.prinsipalId ?? '',
			customerId: item?.customerId ?? '',
			customerName: item?.customerName ?? ''
		};
	});

	let custOpen = $state(false);
	let custRows = $state<{ customerId: string; customerName: string; tipeHarga: string }[]>([]);
	let custLoading = $state(false);
	async function openCustomer() {
		custLoading = true;
		try {
			if (custRows.length === 0) {
				const res = await fetch('/sales/po-pink/lookup?kind=customer');
				if (!res.ok) throw new Error(String(res.status));
				custRows = await res.json();
			}
			custOpen = true;
		} catch {
			toast.error('Gagal memuat daftar customer.');
		} finally {
			custLoading = false;
		}
	}

	let lineOpen = $state(false);
	let lineEditing = $state<PinkLine | null>(null);
	let removing = $state<PinkLine | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();
	const sum = (k: 'qtySo' | 'qtyAvailable' | 'qty') => lines.reduce((a, l) => a + l[k], 0);
	const prinsipalLabel = $derived(lookups.prinsipal.find((o) => o.value === f.prinsipalId)?.label ?? (item?.namaPrinsipal || 'Pilih prinsipal…'));
</script>

{#snippet staticField(label: string, value: string)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm" title={value}>{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1100px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah PO Pink' : `PO Pink — ${item?.namaPrinsipal}`}</Dialog.Title>
			<Dialog.Description>{creating ? 'Simpan dulu header, lalu tambahkan barang.' : `${jenisLabel(item?.jenisTransaksi ?? '')} · ${formatNumber(lines.length)} barang`}</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/save"
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				if (creating && !f.prinsipalId) {
					toast.error('Prinsipal wajib dipilih.');
					cancel();
					return;
				}
				if (!f.customerId) {
					toast.error('Customer wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const id = (result.data as { id?: string })?.id;
						toast.success(creating ? 'PO Pink dibuat. Silakan tambah barang.' : 'PO Pink diperbarui.');
						const url = new URL(pageState.url);
						if (id) url.searchParams.set('pp', id);
						if (creating) url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={item?.id ?? ''} />
			<input type="hidden" name="jenisTransaksi" value={f.jenisTransaksi} />
			<input type="hidden" name="prinsipalId" value={f.prinsipalId} />
			<input type="hidden" name="customerId" value={f.customerId} />
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				<div class="grid min-w-0 gap-1.5">
					<Label for="pp-tgl">Tanggal *</Label>
					<DateField id="pp-tgl" name="tanggal" bind:value={f.tanggal} required />
				</div>
				{#if creating}
					<div class="grid min-w-0 gap-1.5">
						<Label>Jenis P.O. *</Label>
						<div class="flex gap-1 rounded-md border p-1">
							{#each JENIS as o (o.value)}
								<button
									type="button"
									class={['flex-1 rounded px-2 py-1 text-sm', f.jenisTransaksi === o.value ? 'bg-primary text-primary-foreground' : 'hover:bg-muted']}
									onclick={() => (f.jenisTransaksi = o.value)}>{o.label}</button
								>
							{/each}
						</div>
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label>Prinsipal *</Label>
						<Select.Root type="single" value={f.prinsipalId} onValueChange={(v) => (f.prinsipalId = v)}>
							<Select.Trigger class="w-full min-w-0"><span class="truncate">{prinsipalLabel}</span></Select.Trigger>
							<Select.Content>
								{#each lookups.prinsipal as o (o.value)}<Select.Item value={o.value} label={o.label} />{/each}
							</Select.Content>
						</Select.Root>
					</div>
				{:else}
					{@render staticField('Jenis P.O.', jenisLabel(f.jenisTransaksi))}
					{@render staticField('Prinsipal', item?.namaPrinsipal ?? '')}
				{/if}
				<div class="grid min-w-0 gap-1.5">
					<Label>Customer *</Label>
					<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={custLoading} onclick={openCustomer}>
						<span class="truncate">{f.customerId ? f.customerName || f.customerId : 'Pilih customer…'}</span>
						{#if custLoading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
					</Button>
				</div>
			</div>
			<div class="flex justify-end gap-2">
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={saving}>{creating ? 'Batal' : 'Tutup'}</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					{creating ? 'Simpan & Tambah Barang' : 'Simpan Header'}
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
						}}><Plus /> Tambah Barang</Button
					>
				</div>
				<div class="max-h-[40vh] overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead class="sticky top-0 bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Kode Produk</th>
								<th class="px-3 py-2 font-medium">Nama Produk</th>
								<th class="px-3 py-2 font-medium">Satuan</th>
								<th class="px-3 py-2 text-right font-medium">Qty Sales</th>
								<th class="px-3 py-2 text-right font-medium">Qty P.O. Putih</th>
								<th class="px-3 py-2 text-right font-medium">Qty P.O. Pink</th>
								<th class="px-3 py-2 text-right font-medium">Qty Gudang Utama</th>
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
												<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.stokId}</td>
												<td class="max-w-[360px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
												<td class="px-3 py-1.5">{l.satuan}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qtySo)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qtyAvailable)}</td>
												<td class="px-3 py-1.5 text-right font-medium tabular-nums">{formatNumber(l.qty)}</td>
												<td class="px-3 py-1.5 text-right text-muted-foreground tabular-nums">{formatNumber(l.qtyAkhir)}</td>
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
								<tr><td colspan="7" class="px-3 py-6 text-center text-muted-foreground">Belum ada barang. Klik Tambah Barang.</td></tr>
							{/each}
						</tbody>
						{#if lines.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="3">Total</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('qtySo'))}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('qtyAvailable'))}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(sum('qty'))}</td>
									<td></td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>
				<p class="text-xs text-muted-foreground">Klik kanan (atau klik dua kali) barang → Edit / Delete.</p>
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
		{ key: 'customerName', label: 'Nama Customer' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.customerId = r.customerId;
		f.customerName = r.customerName;
	}}
/>

{#if item}
	<PinkLineDialog bind:open={lineOpen} ppId={item.id} jenis={item.jenisTransaksi} line={lineEditing} />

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
					toast.success('Barang dihapus.');
					await invalidateAll();
				} else if (result.type === 'failure') {
					toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
				}
			};
		}}
	>
		<input type="hidden" name="id" value={item.id} />
		<input type="hidden" name="lineId" value={removing?.id ?? ''} />
	</form>

	<ConfirmDialog
		bind:open={confirmOpen}
		title="Hapus barang?"
		description={removing ? `${removing.stokId} — ${removing.namaProduk} dihapus dari PO Pink ini.` : ''}
		confirmLabel="Hapus"
		cancelLabel="Batal"
		loading={removeLoading}
		onConfirm={() => removeForm?.requestSubmit()}
	/>
{/if}
