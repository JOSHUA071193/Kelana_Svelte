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
	import { computeUm, UM_KETERANGAN, type UangMuka, type UmCustomer, type UmSo } from '$lib/types/uang-muka';

	/** tAR_UM1 createForm1 / editForm1: one down payment for a KONTRAK sales order. */
	let { open = $bindable(false), item, ppn }: { open?: boolean; item: UangMuka | null; ppn: number } = $props();

	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({
		tgl: '',
		tglJthTempo: '',
		customerId: '',
		customerName: '',
		salesOrderId1: '',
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
		// The old `New` rule: today, due today, the member's PPN, Keterangan "UANG MUKA PENJUALAN".
		f = {
			tgl: item?.tgl ?? today,
			tglJthTempo: item?.tglJthTempo ?? today,
			customerId: item?.customerId ?? '',
			customerName: item?.customerName ?? '',
			salesOrderId1: item?.salesOrderId1 ?? '',
			orderReff: item?.orderReff ?? '',
			buktiReff: item?.buktiReff ?? '',
			currId: item?.currId ?? 'RP',
			ppn: item?.ppn ?? ppn,
			kotor: item?.totalKotor ?? 0,
			keterangan: item?.keterangan ?? UM_KETERANGAN
		};
	});
	const t = $derived(computeUm(f.kotor ?? 0, f.ppn));

	let custOpen = $state(false);
	let custRows = $state<UmCustomer[]>([]);
	let soOpen = $state(false);
	let soRows = $state<UmSo[]>([]);
	let busy = $state<'' | 'customer' | 'so'>('');
	async function openCustomer() {
		busy = 'customer';
		try {
			if (custRows.length === 0) {
				const res = await fetch('/sales/uang-muka/lookup?kind=customer');
				if (!res.ok) throw new Error(String(res.status));
				custRows = await res.json();
			}
			custOpen = true;
		} catch {
			toast.error('Gagal memuat daftar customer.');
		} finally {
			busy = '';
		}
	}
	async function openSo() {
		if (!f.customerId) {
			toast.error('Pilih customer dulu.');
			return;
		}
		busy = 'so';
		try {
			const res = await fetch(`/sales/uang-muka/lookup?kind=so&customer=${encodeURIComponent(f.customerId)}`);
			if (!res.ok) throw new Error(String(res.status));
			soRows = ((await res.json()) as UmSo[]).map((r) => ({ ...r, tgl: r.tgl.split('-').reverse().join('-') }));
			if (soRows.length === 0) toast.info('Customer ini tidak punya sales order KONTRAK yang masih berjalan.');
			else soOpen = true;
		} catch {
			toast.error('Gagal memuat daftar sales order.');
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
			<Dialog.Title>{creating ? 'Tambah Uang Muka Penjualan' : `Uang Muka — ${item?.customerName}`}</Dialog.Title>
			<Dialog.Description>Uang muka untuk sales order KONTRAK. PPN dan netto dihitung otomatis.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/umSave"
			use:enterToNext
			class="grid min-w-0 gap-4"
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
			<input type="hidden" name="customerId" value={f.customerId} />
			<input type="hidden" name="salesOrderId1" value={f.salesOrderId1} />
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="grid min-w-0 gap-1.5">
					<Label for="um-tgl">Tanggal *</Label>
					<DateField id="um-tgl" name="tgl" bind:value={f.tgl} required />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="um-jt">Tanggal Jth Tempo *</Label>
					<DateField id="um-jt" name="tglJthTempo" bind:value={f.tglJthTempo} required />
				</div>
				{#if creating}
					<div class="grid min-w-0 gap-1.5">
						<Label>Customer ID# *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy !== ''} onclick={openCustomer}>
							<span class="truncate">{f.customerId ? `${f.customerName} (${f.customerId})` : 'Pilih customer…'}</span>
							{#if busy === 'customer'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label>Link Sales Order *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy !== ''} onclick={openSo}>
							<span class="truncate">{f.salesOrderId1 ? f.orderReff : 'Pilih SO KONTRAK…'}</span>
							{#if busy === 'so'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
				{:else}
					{@render staticField('Nama Customer', `${f.customerName} (${f.customerId})`)}
					{@render staticField('Link Sales Order', f.orderReff)}
				{/if}
				{@render staticField('Order Reff', f.orderReff)}
				{@render staticField('Bukti Reff', f.buktiReff)}
				{@render staticField('Curr. ID#', f.currId)}
				{@render staticField('% PPN', formatNumber(f.ppn), true)}
				<div class="grid min-w-0 gap-1.5">
					<Label for="um-kotor">Total Kotor *</Label>
					<MaskedNumberInput id="um-kotor" name="totalKotor" bind:value={f.kotor} decimals={2} maxIntegerDigits={13} class="text-right" />
				</div>
				{@render staticField('Total Potongan', formatNumber(0), true)}
				{@render staticField('Total PPN', formatNumber(t.totalPPN), true)}
				{@render staticField('Total Netto', formatNumber(t.totalNetto), true)}
				<div class="grid min-w-0 gap-1.5 sm:col-span-2">
					<Label for="um-ket">Keterangan *</Label>
					<Input id="um-ket" name="keterangan" bind:value={f.keterangan} maxlength={100} class="uppercase" />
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
			f.orderReff = '';
			f.buktiReff = '';
			f.currId = 'RP';
			f.ppn = ppn;
		}
		f.customerId = r.customerId;
		f.customerName = r.customerName;
	}}
/>

<LookupPickerDialog
	bind:open={soOpen}
	title="Pilih Sales Order KONTRAK"
	rows={soRows}
	keyField="salesOrderId1"
	selectedKey={f.salesOrderId1}
	allowClear={false}
	columns={[
		{ key: 'orderId', label: 'Order ID' },
		{ key: 'tgl', label: 'Tanggal' },
		{ key: 'orderReff', label: 'Order Reff' },
		{ key: 'ppn', label: '% PPN', class: 'text-right tabular-nums' },
		{ key: 'currId', label: 'Curr' },
		{ key: 'total', label: 'Total Kontrak', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.salesOrderId1 = r.salesOrderId1;
		f.orderReff = r.orderId;
		f.buktiReff = r.orderReff;
		f.currId = r.currId;
		f.ppn = Number(r.ppn);
	}}
/>
