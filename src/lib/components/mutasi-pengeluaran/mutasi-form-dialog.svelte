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
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { formatNumber } from '$lib/format';
	import { todayIso } from '$lib/field-format';
	import MutasiLineDialog from './mutasi-line-dialog.svelte';
	import { JENIS_MUTASI, type JenisMutasi, type Mutasi, type MutasiCustomer, type MutasiLine, type MutasiLookups } from '$lib/types/mutasi-pengeluaran';

	/**
	 * The transfer form (tMutasiOut1 createForm1 / editForm1) and — once saved — its items
	 * (tMutasiOut2; the old a13 kept the form open on the new record). The date and the two
	 * warehouses are fixed after the first save, as the old edit form showed them static.
	 */
	let { open = $bindable(false), item, lines, lookups }: { open?: boolean; item: Mutasi | null; lines: MutasiLine[]; lookups: MutasiLookups } = $props();

	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({
		tgl: '',
		jenisTransaksi: 'M-BRG' as JenisMutasi,
		customerId: '',
		customerName: '',
		alamat: '',
		cp1: '',
		noHp: '',
		gudangAsal: '',
		gudangTujuan: '',
		orderReff: '',
		keterangan: '-'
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
		// The old New rule: today, Keterangan '-'.
		f = {
			tgl: item?.tgl ?? todayIso(),
			jenisTransaksi: (item?.jenisTransaksi as JenisMutasi) || 'M-BRG',
			customerId: item?.customerId ?? '',
			customerName: item?.customerName ?? '',
			alamat: item?.alamat ?? '',
			cp1: item?.cp1 ?? '',
			noHp: item?.noHp ?? '',
			gudangAsal: item?.gudangAsal ?? '',
			gudangTujuan: item?.gudangTujuan ?? '',
			orderReff: item?.orderReff ?? '',
			keterangan: item?.keterangan ?? '-'
		};
	});
	const pinjaman = $derived(f.jenisTransaksi === 'M-PJM');

	/* --- Customer lookup ---------------------------------------------------------------------- */
	let custOpen = $state(false);
	let custRows = $state<MutasiCustomer[]>([]);
	let custLoading = $state(false);
	async function openCustomer() {
		if (custRows.length === 0) {
			custLoading = true;
			try {
				const res = await fetch('/inventory/mutasi-pengeluaran/lookup?kind=customer');
				if (!res.ok) throw new Error(String(res.status));
				custRows = await res.json();
			} catch {
				toast.error('Gagal memuat daftar customer.');
			} finally {
				custLoading = false;
			}
		}
		custOpen = custRows.length > 0;
	}

	/* --- Items -------------------------------------------------------------------------------- */
	let lineOpen = $state(false);
	let removing = $state<MutasiLine | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();
	const totalQty = $derived(lines.reduce((a, l) => a + l.qty, 0));
	const gudangLabel = (v: string) => lookups.gudang.find((o) => o.value === v)?.label ?? v;
</script>

{#snippet staticField(label: string, value: string)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm" title={value}>{value || '-'}</div>
	</div>
{/snippet}

{#snippet gudangPick(name: 'gudangAsal' | 'gudangTujuan', label: string)}
	{@const shown = f[name] ? gudangLabel(f[name]) : 'Pilih gudang…'}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label} *</Label>
		<input type="hidden" {name} value={f[name]} />
		<Select.Root type="single" value={f[name]} onValueChange={(v) => (f[name] = v)}>
			<Select.Trigger class="w-full min-w-0" title={shown}><span class="truncate">{shown}</span></Select.Trigger>
			<Select.Content>
				{#each lookups.gudang as o (o.value)}<Select.Item value={o.value} label={o.label} />{:else}<div class="px-2 py-1.5 text-sm text-muted-foreground">
						Belum ada gudang BJ yang aktif.
					</div>{/each}
			</Select.Content>
		</Select.Root>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1100px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Pengeluaran Barang' : `Pengeluaran Barang — ${item?.orderReff}`}</Dialog.Title>
			<Dialog.Description>
				{creating ? 'Simpan dulu header mutasi, lalu tambahkan barang.' : `${item?.namaGudangAsal} → ${item?.namaGudangTujuan} · ${formatNumber(lines.length)} item`}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/save"
			use:enterToNext
			class="grid min-w-0 gap-5"
			use:enhance={({ cancel }) => {
				if (pinjaman && !f.customerId) {
					toast.error('Customer wajib dipilih untuk Mutasi Pinjaman.');
					cancel();
					return;
				}
				if (creating && (!f.gudangAsal || !f.gudangTujuan)) {
					toast.error('Gudang asal dan tujuan wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const id = (result.data as { id?: string })?.id;
						toast.success(creating ? 'Mutasi dibuat. Silakan tambah barang.' : 'Mutasi diperbarui.');
						const url = new URL(pageState.url);
						if (id) url.searchParams.set('mt', id);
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
			<input type="hidden" name="customerId" value={f.customerId} />
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{#if creating}
					<div class="grid min-w-0 gap-1.5">
						<Label for="mt-tgl">Tanggal *</Label>
						<DateField id="mt-tgl" name="tgl" bind:value={f.tgl} required />
					</div>
				{:else}
					{@render staticField('Tanggal', f.tgl.split('-').reverse().join('-'))}
				{/if}
				<div class="grid min-w-0 gap-1.5">
					<Label>Jenis Transaksi *</Label>
					<div class="flex gap-1 rounded-md border p-1">
						{#each JENIS_MUTASI as o (o.value)}
							<button
								type="button"
								class={['flex-1 rounded px-2 py-1 text-sm', f.jenisTransaksi === o.value ? 'bg-primary text-primary-foreground' : 'hover:bg-muted']}
								aria-pressed={f.jenisTransaksi === o.value}
								onclick={() => (f.jenisTransaksi = o.value)}>{o.label}</button
							>
						{/each}
					</div>
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="mt-reff">Mutasi Reff# *</Label>
					<Input id="mt-reff" name="orderReff" bind:value={f.orderReff} maxlength={25} required class="uppercase" />
				</div>
				{#if creating}
					{@render gudangPick('gudangAsal', 'Dikeluarkan Dari#')}
					{@render gudangPick('gudangTujuan', 'Untuk Gudang#')}
				{:else}
					{@render staticField('Dikeluarkan Dari#', item?.namaGudangAsal || f.gudangAsal)}
					{@render staticField('Untuk Gudang#', item?.namaGudangTujuan || f.gudangTujuan)}
				{/if}
				{#if creating && f.gudangAsal && f.gudangAsal === f.gudangTujuan}
					<p class="self-end pb-2 text-xs text-amber-600">Gudang asal dan tujuan sama — mutasi ini nanti ditolak saat diproses.</p>
				{/if}
			</div>

			{#if pinjaman}
				<div class="grid gap-3 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-3">
					<div class="grid min-w-0 gap-1.5">
						<Label>Customer ID *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={custLoading} onclick={openCustomer}>
							<span class="truncate">{f.customerId ? `${f.customerName} (${f.customerId})` : 'Pilih customer…'}</span>
							{#if custLoading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label for="mt-cp1">Kontak Person</Label>
						<Input id="mt-cp1" name="cp1" bind:value={f.cp1} maxlength={75} />
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label for="mt-hp">No HP</Label>
						<Input id="mt-hp" name="noHp" bind:value={f.noHp} maxlength={25} />
					</div>
					<div class="grid min-w-0 gap-1.5 sm:col-span-2 lg:col-span-3">
						<Label for="mt-alamat">Alamat</Label>
						<Textarea id="mt-alamat" name="alamat" bind:value={f.alamat} maxlength={250} rows={3} />
					</div>
				</div>
			{/if}

			<div class="grid min-w-0 gap-1.5">
				<Label for="mt-ket">Keterangan</Label>
				<Textarea id="mt-ket" name="keterangan" bind:value={f.keterangan} maxlength={100} rows={2} class="uppercase" />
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
					<h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Detail Barang ({formatNumber(lines.length)})</h3>
					<Button size="sm" onclick={() => (lineOpen = true)}><Plus /> Tambah Barang</Button>
				</div>
				<div class="max-h-[40vh] overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead class="sticky top-0 bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Stok ID#</th>
								<th class="px-3 py-2 font-medium">Nama Produk</th>
								<th class="px-3 py-2 font-medium">Sat Kecil</th>
								<th class="px-3 py-2 text-right font-medium">Total Qty</th>
								<th class="w-10"></th>
							</tr>
						</thead>
						<tbody>
							{#each lines as l (l.id)}
								<ContextMenu.Root>
									<ContextMenu.Trigger>
										{#snippet child({ props })}
											<tr {...props} class="cursor-default border-b last:border-0 hover:bg-muted/50">
												<td class="px-3 py-1.5 font-medium whitespace-nowrap">{l.produkId}</td>
												<td class="max-w-[420px] truncate px-3 py-1.5" title={l.namaProduk}>{l.namaProduk}</td>
												<td class="px-3 py-1.5">{l.satKecil}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(l.qty)}</td>
												<td class="px-1 py-1 text-right">
													<Button
														variant="ghost"
														size="icon"
														class="size-7 text-destructive"
														title="Hapus barang"
														onclick={() => {
															removing = l;
															confirmOpen = true;
														}}><Trash /></Button
													>
												</td>
											</tr>
										{/snippet}
									</ContextMenu.Trigger>
									<ContextMenu.Content>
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
								<tr><td colspan="5" class="px-3 py-6 text-center text-muted-foreground">Belum ada barang. Klik Tambah Barang.</td></tr>
							{/each}
						</tbody>
						{#if lines.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="3">Total</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(totalQty)}</td>
									<td></td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>
				<p class="text-xs text-muted-foreground">Klik kanan → Delete (atau ikon tempat sampah) untuk membuang barang.</p>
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
		{ key: 'customerId', label: 'Customer ID#' },
		{ key: 'customerName', label: 'Nama Customer' },
		{ key: 'kontak', label: 'Kontak Person 1' },
		{ key: 'phone', label: 'Phone' },
		{ key: 'alamat', label: 'Customer Address' }
	]}
	onSelect={(r) => {
		if (!r) return;
		// The old lookup's copy: Alamat, CP1 and NoHP from the customer.
		f.customerId = r.customerId;
		f.customerName = r.customerName;
		f.alamat = r.alamat;
		f.cp1 = r.kontak;
		f.noHp = r.phone;
	}}
/>

{#if item}
	<MutasiLineDialog bind:open={lineOpen} mtId={item.id} gudang={item.namaGudangAsal || item.gudangAsal} />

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
		description={removing ? `${removing.produkId} — ${removing.namaProduk} dihapus dari mutasi ini.` : ''}
		confirmLabel="Hapus"
		cancelLabel="Batal"
		loading={removeLoading}
		onConfirm={() => removeForm?.requestSubmit()}
	/>
{/if}
