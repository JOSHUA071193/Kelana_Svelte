<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Textarea } from '$lib/components/ui/textarea';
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
	import KwLineDialog from './kw-line-dialog.svelte';
	import type { KwCustomer, KwLine, KwPiutang, Kwitansi } from '$lib/types/kwitansi';

	/**
	 * A draft receipt (tKwitansi1 / tKwitansi1_Tagihan createForm1 / editForm1). Uang Muka picks the
	 * customer's down payment; Tagihan, once saved, stays open on its list of invoices (old a13).
	 */
	let {
		open = $bindable(false),
		tab,
		item,
		lines
	}: { open?: boolean; tab: 'uang-muka' | 'tagihan'; item: Kwitansi | null; lines: KwLine[] } = $props();

	const creating = $derived(item === null);
	const tagihan = $derived(tab === 'tagihan');
	let saving = $state(false);

	let f = $state({ customerId: '', customerName: '', namaPenerima: '', tgl: '', keterangan: '', arId: '', fakturId: '', totalNetto: 0 });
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
			customerId: item?.customerId ?? '',
			customerName: item?.customerName ?? '',
			namaPenerima: item?.namaPenerima ?? '',
			tgl: item?.tgl ?? todayIso(),
			keterangan: item?.keterangan ?? '',
			arId: item?.arId ?? '',
			fakturId: item?.fakturId ?? '',
			totalNetto: item?.totalNetto ?? 0
		};
	});

	/* --- Customer lookup (ddw_mCustomer) -------------------------------------------------------- */
	let custOpen = $state(false);
	let custRows = $state<KwCustomer[]>([]);
	let custLoading = $state(false);
	async function openCustomer() {
		custLoading = true;
		try {
			if (custRows.length === 0) {
				const res = await fetch('/sales/kwitansi/lookup?kind=customer');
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

	/* --- Uang Muka lookup (dropdown_kwitansi_uangmuka) ------------------------------------------ */
	let umOpen = $state(false);
	let umRows = $state<KwPiutang[]>([]);
	let umLoading = $state(false);
	async function openUangMuka() {
		if (!f.customerId) {
			toast.error('Pilih customer dulu.');
			return;
		}
		umLoading = true;
		try {
			const res = await fetch(`/sales/kwitansi/lookup?kind=uangmuka&customer=${encodeURIComponent(f.customerId)}`);
			if (!res.ok) throw new Error(String(res.status));
			umRows = ((await res.json()) as KwPiutang[]).map((r) => ({ ...r, tgl: r.tgl.split('-').reverse().join('-') }));
			if (umRows.length === 0) toast.info('Customer ini belum punya uang muka.');
			else umOpen = true;
		} catch {
			toast.error('Gagal memuat daftar uang muka.');
		} finally {
			umLoading = false;
		}
	}

	/* --- Invoices (Tagihan) ----------------------------------------------------------------------- */
	let lineOpen = $state(false);
	let lineEditing = $state<KwLine | null>(null);
	let removing = $state<KwLine | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();
	const lineSum = $derived(lines.reduce((a, l) => a + l.totalNetto, 0));
	const tglShow = (iso: string) => (iso ? iso.split('-').reverse().join('-') : '');
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class={['max-h-[94vh] grid-cols-1 overflow-y-auto', tagihan && item ? 'sm:max-w-[min(1000px,95vw)]' : 'sm:max-w-2xl']}>
		<Dialog.Header>
			<Dialog.Title>{creating ? `Tambah Kwitansi ${tagihan ? 'Tagihan' : 'Uang Muka'}` : `Kwitansi ${tagihan ? 'Tagihan' : 'Uang Muka'} — ${item?.customerName}`}</Dialog.Title>
			<Dialog.Description>
				{#if tagihan}{creating ? 'Simpan dulu kwitansi, lalu tambahkan invoice yang ditagih.' : `${formatNumber(lines.length)} invoice · total ${formatNumber(lineSum)}`}{:else}Kwitansi untuk uang muka customer.{/if}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/kwSave"
			use:enterToNext
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				if (creating && !f.customerId) {
					toast.error('Kode Customer wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const id = (result.data as { kwId?: string })?.kwId;
						toast.success(creating ? (tagihan ? 'Kwitansi dibuat. Silakan tambah invoice.' : 'Kwitansi dibuat.') : 'Kwitansi diperbarui.');
						if (!tagihan) open = false;
						const url = new URL(pageState.url);
						if (id && tagihan) url.searchParams.set('kw', id);
						if (creating) url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="tab" value={tab} />
			<input type="hidden" name="kwId" value={item?.id ?? ''} />
			<input type="hidden" name="customerId" value={f.customerId} />
			<input type="hidden" name="arId" value={f.arId} />
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="grid min-w-0 gap-1.5 sm:col-span-2">
					<Label>Kode Customer# *</Label>
					{#if creating}
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={custLoading} onclick={openCustomer}>
							<span class="truncate">{f.customerId ? `${f.customerName} (${f.customerId})` : 'Pilih customer…'}</span>
							{#if custLoading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					{:else}
						<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm">{f.customerName} ({f.customerId})</div>
					{/if}
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="kw-penerima">Nama Penerima *</Label>
					<Input id="kw-penerima" name="namaPenerima" bind:value={f.namaPenerima} maxlength={150} class="uppercase" />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="kw-tgl">Tanggal Kwitansi *</Label>
					<DateField id="kw-tgl" name="tgl" bind:value={f.tgl} required />
				</div>
				{#if !tagihan}
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label>Uang Muka *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={umLoading} onclick={openUangMuka}>
							<span class="truncate">{f.arId ? `${f.fakturId}` : 'Pilih uang muka customer…'}</span>
							{#if umLoading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
					{@render staticField('Faktur ID', f.fakturId)}
					{@render staticField('Total Nilai', formatNumber(f.totalNetto), true)}
				{/if}
				<div class="grid min-w-0 gap-1.5 sm:col-span-2">
					<Label for="kw-ket">Untuk Pembayaran *</Label>
					<Textarea id="kw-ket" name="keterangan" bind:value={f.keterangan} maxlength={250} rows={4} />
				</div>
			</div>
			<div class="flex justify-end gap-2">
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={saving}>{creating ? 'Batal' : 'Tutup'}</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					{creating && tagihan ? 'Simpan & Tambah Invoice' : 'Simpan'}
				</Button>
			</div>
		</form>

		{#if tagihan && item}
			<section class="grid min-w-0 gap-3">
				<div class="flex items-center justify-between gap-2 border-b pb-1.5">
					<h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Daftar Invoice ({formatNumber(lines.length)})</h3>
					<Button
						size="sm"
						onclick={() => {
							lineEditing = null;
							lineOpen = true;
						}}><Plus /> Tambah Invoice</Button
					>
				</div>
				<div class="max-h-[40vh] overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead class="sticky top-0 bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">No. Invoice</th>
								<th class="px-3 py-2 font-medium">Tgl Invoice</th>
								<th class="px-3 py-2 text-right font-medium">Total Netto</th>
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
												<td class="px-3 py-1.5 font-medium">{l.buktiId}</td>
												<td class="px-3 py-1.5">{tglShow(l.tgl)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.totalNetto)}</td>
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
								<tr><td colspan="3" class="px-3 py-6 text-center text-muted-foreground">Belum ada invoice. Klik Tambah Invoice.</td></tr>
							{/each}
						</tbody>
						{#if lines.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="2">Total</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(lineSum)}</td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>
				<p class="text-xs text-muted-foreground">Klik kanan (atau klik dua kali) invoice → Edit / Delete.</p>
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
		{ key: 'customerAddress', label: 'Alamat' }
	]}
	onSelect={(r) => {
		if (!r) return;
		if (r.customerId !== f.customerId) {
			f.arId = '';
			f.fakturId = '';
			f.totalNetto = 0;
		}
		f.customerId = r.customerId;
		f.customerName = r.customerName;
		// The old lookup copied the customer's name into Nama Penerima.
		f.namaPenerima = r.customerName.toUpperCase();
	}}
/>

<LookupPickerDialog
	bind:open={umOpen}
	title="Pilih Uang Muka"
	rows={umRows}
	keyField="arId"
	selectedKey={f.arId}
	allowClear={false}
	columns={[
		{ key: 'buktiId', label: 'Faktur' },
		{ key: 'tgl', label: 'Tanggal' },
		{ key: 'orderReff', label: 'Order Reff' },
		{ key: 'buktiReff', label: 'Reff ID' },
		{ key: 'total', label: 'Uang Muka', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.arId = r.arId;
		f.fakturId = r.buktiId;
		f.totalNetto = Number(r.nilai);
	}}
/>

{#if tagihan && item}
	<KwLineDialog bind:open={lineOpen} kwId={item.id} line={lineEditing} />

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
					toast.success('Invoice dihapus dari kwitansi.');
					await invalidateAll();
				} else if (result.type === 'failure') {
					toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
				}
			};
		}}
	>
		<input type="hidden" name="kwId" value={item.id} />
		<input type="hidden" name="lineId" value={removing?.id ?? ''} />
	</form>

	<ConfirmDialog
		bind:open={confirmOpen}
		title="Hapus invoice?"
		description={removing ? `${removing.buktiId} (${formatNumber(removing.totalNetto)}) dihapus dari kwitansi ini.` : ''}
		confirmLabel="Hapus"
		cancelLabel="Batal"
		loading={removeLoading}
		onConfirm={() => removeForm?.requestSubmit()}
	/>
{/if}
