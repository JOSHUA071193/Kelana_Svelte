<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import DateField from '$lib/components/shared/date-field.svelte';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import { formatNumber } from '$lib/format';
	import { todayIso } from '$lib/field-format';
	import { computeUm } from '$lib/types/uang-muka';
	import { UMB_KETERANGAN, type UangMukaPembelian, type UmbPo, type UmbSupplier } from '$lib/types/uang-muka-pembelian';

	/**
	 * tAP_UM1 createForm1 / editForm1: one down payment to a supplier for one of its open Purchase
	 * Orders. Picking the P.O also fills Total Kotor with its Total Kontrak, as the old lookup did.
	 */
	let { open = $bindable(false), item, ppn }: { open?: boolean; item: UangMukaPembelian | null; ppn: number } = $props();

	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({
		tgl: '',
		tglJthTempo: '',
		supplierId: '',
		namaSupplier: '',
		purchaseOrderId1: '',
		orderReff: '',
		buktiReff: '',
		currId: 'RP',
		ppn: 0,
		kotor: 0 as number | null,
		keterangan: ''
	});

	$effect(() => {
		if (!open) return;
		const today = todayIso();
		// The old `New` rule: today, due today, the member's PPN, Keterangan "UANG MUKA PEMBELIAN".
		f = {
			tgl: item?.tgl ?? today,
			tglJthTempo: item?.tglJthTempo ?? today,
			supplierId: item?.supplierId ?? '',
			namaSupplier: item?.namaSupplier ?? '',
			purchaseOrderId1: item?.purchaseOrderId1 ?? '',
			orderReff: item?.orderReff ?? '',
			buktiReff: item?.buktiReff ?? '',
			currId: item?.currId ?? 'RP',
			ppn: item?.ppn ?? ppn,
			kotor: item?.totalKotor ?? 0,
			keterangan: item?.keterangan ?? UMB_KETERANGAN
		};
	});
	const t = $derived(computeUm(f.kotor ?? 0, f.ppn));

	let supOpen = $state(false);
	let supRows = $state<UmbSupplier[]>([]);
	let poOpen = $state(false);
	let poRows = $state<UmbPo[]>([]);
	let busy = $state<'' | 'supplier' | 'po'>('');
	async function openSupplier() {
		busy = 'supplier';
		try {
			if (supRows.length === 0) {
				const res = await fetch('/purchase/uang-muka/lookup?kind=supplier');
				if (!res.ok) throw new Error(String(res.status));
				supRows = await res.json();
			}
			supOpen = true;
		} catch {
			toast.error('Gagal memuat daftar supplier.');
		} finally {
			busy = '';
		}
	}
	async function openPo() {
		if (!f.supplierId) {
			toast.error('Pilih supplier dulu.');
			return;
		}
		busy = 'po';
		try {
			const res = await fetch(`/purchase/uang-muka/lookup?kind=po&supplier=${encodeURIComponent(f.supplierId)}`);
			if (!res.ok) throw new Error(String(res.status));
			poRows = ((await res.json()) as UmbPo[]).map((r) => ({ ...r, tgl: r.tgl.split('-').reverse().join('-') }));
			if (poRows.length === 0) toast.info('Supplier ini tidak punya Purchase Order yang masih berjalan.');
			else poOpen = true;
		} catch {
			toast.error('Gagal memuat daftar purchase order.');
		} finally {
			busy = '';
		}
	}
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Uang Muka Pembelian' : `Uang Muka — ${item?.namaSupplier}`}</Dialog.Title>
			<Dialog.Description>Uang muka untuk Purchase Order yang belum selesai. PPN dan netto dihitung otomatis.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/umSave"
			use:enterToNext
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				if (creating && (!f.supplierId || !f.purchaseOrderId1)) {
					toast.error(!f.supplierId ? 'Supplier wajib dipilih.' : 'Purchase Order wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success(creating ? 'Uang muka dibuat.' : 'Uang muka diperbarui.');
						open = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="umId" value={item?.id ?? ''} />
			<input type="hidden" name="supplierId" value={f.supplierId} />
			<input type="hidden" name="purchaseOrderId1" value={f.purchaseOrderId1} />
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="grid min-w-0 gap-1.5">
					<Label for="umb-tgl">Tanggal *</Label>
					<DateField id="umb-tgl" name="tgl" bind:value={f.tgl} required />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="umb-jt">Tanggal Jth Tempo *</Label>
					<DateField id="umb-jt" name="tglJthTempo" bind:value={f.tglJthTempo} required />
				</div>
				{#if creating}
					<div class="grid min-w-0 gap-1.5">
						<Label>Supplier ID# *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy !== ''} onclick={openSupplier}>
							<span class="truncate">{f.supplierId ? `${f.namaSupplier} (${f.supplierId})` : 'Pilih supplier…'}</span>
							{#if busy === 'supplier'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label>Link Purchase Order *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy !== ''} onclick={openPo}>
							<span class="truncate">{f.purchaseOrderId1 ? f.orderReff : 'Pilih Purchase Order…'}</span>
							{#if busy === 'po'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
				{:else}
					{@render staticField('Nama Supplier', `${f.namaSupplier} (${f.supplierId})`)}
					{@render staticField('Link Purchase Order', f.orderReff)}
				{/if}
				{@render staticField('No. P.O.', f.orderReff)}
				{@render staticField('Reff P.O. Pink', f.buktiReff)}
				{@render staticField('Curr. ID#', f.currId)}
				{@render staticField('% PPN', formatNumber(f.ppn), true)}
				<div class="grid min-w-0 gap-1.5">
					<Label for="umb-kotor">Total Kotor *</Label>
					<MaskedNumberInput id="umb-kotor" name="totalKotor" bind:value={f.kotor} decimals={2} maxIntegerDigits={13} class="text-right" />
				</div>
				{@render staticField('Total Potongan', formatNumber(0), true)}
				{@render staticField('Total PPN', formatNumber(t.totalPPN), true)}
				{@render staticField('Total Netto', formatNumber(t.totalNetto), true)}
				<div class="grid min-w-0 gap-1.5 sm:col-span-2">
					<Label for="umb-ket">Keterangan *</Label>
					<Input id="umb-ket" name="keterangan" bind:value={f.keterangan} maxlength={100} class="uppercase" />
				</div>
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<LookupPickerDialog
	bind:open={supOpen}
	title="Daftar Supplier"
	rows={supRows}
	keyField="supplierId"
	selectedKey={f.supplierId}
	allowClear={false}
	columns={[
		{ key: 'supplierId', label: 'Supplier ID#' },
		{ key: 'namaSupplier', label: 'Nama Supplier' },
		{ key: 'currId', label: 'Mata Uang' },
		{ key: 'namaPrinsipal', label: 'Nama Prinsipal' }
	]}
	onSelect={(r) => {
		if (!r) return;
		if (r.supplierId !== f.supplierId) {
			f.purchaseOrderId1 = '';
			f.orderReff = '';
			f.buktiReff = '';
			f.currId = 'RP';
			f.ppn = ppn;
		}
		f.supplierId = r.supplierId;
		f.namaSupplier = r.namaSupplier;
	}}
/>

<LookupPickerDialog
	bind:open={poOpen}
	title="Pilih Purchase Order"
	rows={poRows}
	keyField="purchaseOrderId1"
	selectedKey={f.purchaseOrderId1}
	allowClear={false}
	columns={[
		{ key: 'orderId', label: 'Order#' },
		{ key: 'tgl', label: 'Tanggal' },
		{ key: 'orderReff', label: 'Reff P.O. Pink' },
		{ key: 'ppn', label: '% PPN', class: 'text-right tabular-nums' },
		{ key: 'currId', label: 'Curr' },
		{ key: 'total', label: 'Total Kontrak', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.purchaseOrderId1 = r.purchaseOrderId1;
		f.orderReff = r.orderId;
		f.buktiReff = r.orderReff;
		f.currId = r.currId;
		f.ppn = Number(r.ppn);
		f.kotor = Number(r.totalKontrak);
	}}
/>
