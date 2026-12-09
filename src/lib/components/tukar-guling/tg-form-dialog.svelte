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
	import TgLineDialog from './tg-line-dialog.svelte';
	import { TG_KIND, type TgCustomer, type TgKind, type TgLine, type TgLookups, type TukarGuling } from '$lib/types/tukar-guling';

	/**
	 * The exchange form (tKSM_TGK1 / tKSP_TGM1 createForm1 / editForm1) and — once saved — its items
	 * (tKSM2 / tKSP2; the old a13 kept the form open on the new record). The date, divisi and
	 * warehouse are fixed after the first save, as the old edit form showed them static. Keluar also
	 * carries the customer's address / contact (copied from the customer, editable) and the courier.
	 * Koreksi Stok (tKSM1 / tKSP1) is the same form without the customer.
	 */
	let {
		open = $bindable(false),
		kind,
		item,
		lines,
		lookups
	}: { open?: boolean; kind: TgKind; item: TukarGuling | null; lines: TgLine[]; lookups: TgLookups } = $props();

	const meta = $derived(TG_KIND[kind]);
	const keluar = $derived(kind === 'keluar');
	const hasCustomer = $derived(meta.customer);
	const gudangLabelText = $derived(meta.gudangLabel);
	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({
		tgl: '',
		divisiId: '',
		gudangId: '',
		customerId: '',
		customerName: '',
		alamat: '',
		cp1: '',
		noHp: '',
		ekspedisiId: '',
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
		// The old New rule: today, Reff and Keterangan '-', the member's first divisi.
		f = {
			tgl: item?.tgl ?? todayIso(),
			divisiId: item?.divisiId ?? lookups.divisi[0]?.value ?? '',
			gudangId: item?.gudangId ?? '',
			customerId: item?.customerId ?? '',
			customerName: item?.customerName ?? '',
			alamat: item?.alamat ?? '',
			cp1: item?.cp1 ?? '',
			noHp: item?.noHp ?? '',
			ekspedisiId: item?.ekspedisiId ?? '',
			orderReff: item?.orderReff ?? '-',
			keterangan: item?.keterangan ?? '-'
		};
	});

	/* --- Customer lookup ---------------------------------------------------------------------- */
	let custOpen = $state(false);
	let custRows = $state<TgCustomer[]>([]);
	let custLoading = $state(false);
	async function openCustomer() {
		if (custRows.length === 0) {
			custLoading = true;
			try {
				const res = await fetch(`${meta.path}/lookup?kind=customer`);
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
	let removing = $state<TgLine | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();
	const totalQty = $derived(lines.reduce((a, l) => a + l.qty, 0));
	const gudangShown = $derived(f.gudangId ? (lookups.gudang.find((o) => o.value === f.gudangId)?.label ?? f.gudangId) : 'Pilih gudang…');
	const eksShown = $derived(f.ekspedisiId ? (lookups.ekspedisi.find((o) => o.value === f.ekspedisiId)?.label ?? f.ekspedisiId) : 'Pilih ekspedisi…');
	const divisiName = (v: string) => lookups.divisi.find((o) => o.value === v)?.label ?? v;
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
			<Dialog.Title>{creating ? `Tambah ${meta.title}` : `${meta.title} — ${item?.orderReff}`}</Dialog.Title>
			<Dialog.Description>
				{creating
					? `Simpan dulu header ${meta.noun.toLowerCase()}, lalu tambahkan barang.`
					: `${hasCustomer ? `${item?.customerName} · ` : ''}${item?.namaGudang} · ${formatNumber(lines.length)} item`}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/save"
			use:enterToNext
			class="grid min-w-0 gap-5"
			use:enhance={({ cancel }) => {
				const missing = hasCustomer && !f.customerId
					? 'Customer wajib dipilih.'
					: keluar && !f.ekspedisiId
						? 'Ekspedisi wajib dipilih.'
						: creating && !f.gudangId
							? `${gudangLabelText} wajib dipilih.`
							: creating && !f.divisiId
								? 'Divisi wajib dipilih.'
								: '';
				if (missing) {
					toast.error(missing);
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const id = (result.data as { id?: string })?.id;
						toast.success(creating ? `${meta.noun} dibuat. Silakan tambah barang.` : `${meta.noun} diperbarui.`);
						const url = new URL(pageState.url);
						if (id) url.searchParams.set('tg', id);
						if (creating) url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={item?.id ?? ''} />
			<input type="hidden" name="customerId" value={f.customerId} />
			<input type="hidden" name="divisiId" value={f.divisiId} />
			<input type="hidden" name="gudangId" value={f.gudangId} />
			<input type="hidden" name="ekspedisiId" value={f.ekspedisiId} />
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{#if creating}
					<div class="grid min-w-0 gap-1.5">
						<Label for="tg-tgl">Tanggal *</Label>
						<DateField id="tg-tgl" name="tgl" bind:value={f.tgl} required />
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label>Divisi ID# *</Label>
						<div class="flex flex-wrap gap-1 rounded-md border p-1">
							{#each lookups.divisi as o (o.value)}
								<button
									type="button"
									class={['flex-1 rounded px-2 py-1 text-sm whitespace-nowrap', f.divisiId === o.value ? 'bg-primary text-primary-foreground' : 'hover:bg-muted']}
									aria-pressed={f.divisiId === o.value}
									onclick={() => (f.divisiId = o.value)}>{o.label}</button
								>
							{:else}
								<span class="px-2 py-1 text-sm text-muted-foreground">Belum ada divisi.</span>
							{/each}
						</div>
					</div>
				{:else}
					{@render staticField('Tanggal', f.tgl.split('-').reverse().join('-'))}
					{@render staticField('Divisi', divisiName(f.divisiId))}
				{/if}
				<div class="grid min-w-0 gap-1.5">
					<Label for="tg-reff">{meta.reffLabel} *</Label>
					<Input id="tg-reff" name="orderReff" bind:value={f.orderReff} maxlength={25} required class="uppercase" />
				</div>
				{#if hasCustomer}
				<div class="grid min-w-0 gap-1.5">
					<Label>{keluar ? 'Customer#' : 'Dari Customer'} *</Label>
					<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={custLoading} onclick={openCustomer}>
						<span class="truncate">{f.customerId ? `${f.customerName} (${f.customerId})` : 'Pilih customer…'}</span>
						{#if custLoading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
					</Button>
				</div>
				{/if}
				{#if creating}
					<div class="grid min-w-0 gap-1.5">
						<Label>{gudangLabelText} *</Label>
						<Select.Root type="single" value={f.gudangId} onValueChange={(v) => (f.gudangId = v)}>
							<Select.Trigger class="w-full min-w-0" title={gudangShown}><span class="truncate">{gudangShown}</span></Select.Trigger>
							<Select.Content>
								{#each lookups.gudang as o (o.value)}<Select.Item value={o.value} label={o.label} />{:else}<div class="px-2 py-1.5 text-sm text-muted-foreground">
										Belum ada gudang BJ yang aktif.
									</div>{/each}
							</Select.Content>
						</Select.Root>
					</div>
				{:else}
					{@render staticField(gudangLabelText, item?.namaGudang || f.gudangId)}
				{/if}
				{#if keluar}
					<div class="grid min-w-0 gap-1.5">
						<Label>Ekspedisi# *</Label>
						<Select.Root type="single" value={f.ekspedisiId} onValueChange={(v) => (f.ekspedisiId = v)}>
							<Select.Trigger class="w-full min-w-0" title={eksShown}><span class="truncate">{eksShown}</span></Select.Trigger>
							<Select.Content>
								{#each lookups.ekspedisi as o (o.value)}<Select.Item value={o.value} label={o.label} />{:else}<div class="px-2 py-1.5 text-sm text-muted-foreground">
										Belum ada ekspedisi yang aktif.
									</div>{/each}
							</Select.Content>
						</Select.Root>
					</div>
				{/if}
			</div>

			{#if keluar}
				<div class="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
					<div class="grid min-w-0 gap-1.5">
						<Label for="tg-cp1">Kontak Person</Label>
						<Input id="tg-cp1" name="cp1" bind:value={f.cp1} maxlength={75} />
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label for="tg-hp">No HP</Label>
						<Input id="tg-hp" name="noHp" bind:value={f.noHp} maxlength={25} />
					</div>
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label for="tg-alamat">Alamat</Label>
						<Textarea id="tg-alamat" name="alamat" bind:value={f.alamat} maxlength={250} rows={3} />
					</div>
				</div>
			{/if}

			<div class="grid min-w-0 gap-1.5">
				<Label for="tg-ket">Keterangan</Label>
				<Textarea id="tg-ket" name="keterangan" bind:value={f.keterangan} maxlength={100} rows={2} class="uppercase" />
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
		f.customerId = r.customerId;
		f.customerName = r.customerName;
		// Keluar's lookup also copied Alamat, CP1 and NoHP from the customer.
		if (keluar) {
			f.alamat = r.alamat;
			f.cp1 = r.kontak;
			f.noHp = r.phone;
		}
	}}
/>

{#if item}
	<TgLineDialog bind:open={lineOpen} tgId={item.id} basePath={meta.path} gudang={item.namaGudang || item.gudangId} keluar={meta.out} />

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
		description={removing ? `${removing.produkId} — ${removing.namaProduk} dihapus dari ${meta.noun.toLowerCase()} ini.` : ''}
		confirmLabel="Hapus"
		cancelLabel="Batal"
		loading={removeLoading}
		onConfirm={() => removeForm?.requestSubmit()}
	/>
{/if}
