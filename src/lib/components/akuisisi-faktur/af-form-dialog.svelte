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
	import { toast } from '$lib/components/ui/sonner';
	import DateField from '$lib/components/shared/date-field.svelte';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import Trash from '@lucide/svelte/icons/trash-2';
	import ListPlus from '@lucide/svelte/icons/list-plus';
	import { formatNumber } from '$lib/format';
	import { todayIso } from '$lib/field-format';
	import { AF_KETERANGAN, computeFaktur, TIPE_DETAIL, type AfDetail, type AfPo, type AfSupplier, type AkuisisiFaktur } from '$lib/types/akuisisi-faktur';

	/**
	 * tAP_AkuisisiFaktur1 createForm1 / editForm1 and — once the invoice exists — its DETAIL
	 * (tAP_AkuisisiFaktur2): Generate Detail LBM, tick the documents the invoice covers, delete rows.
	 * Ticking re-totals the invoice on the server, as the old Select/Unselect did.
	 */
	let { open = $bindable(false), item, detail }: { open?: boolean; item: AkuisisiFaktur | null; detail: AfDetail[] } = $props();

	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({
		tgl: '',
		tglJthTempo: '',
		supplierId: '',
		namaSupplier: '',
		po: null as AfPo | null,
		kotor: 0 as number | null,
		potongan: 0 as number | null
	});

	let seededFor = $state<string | null | undefined>(undefined);
	$effect(() => {
		if (!open) {
			seededFor = undefined;
			return;
		}
		// Re-seed on open and whenever the stored totals move (Select/Unselect re-totals on the server).
		const key = item ? `${item.id}:${item.totalKotor}:${item.totalPotonganUM}` : null;
		if (seededFor === key) return;
		const sameItem = seededFor?.split(':')[0] === item?.id;
		seededFor = key;
		const today = todayIso();
		f = {
			tgl: sameItem ? f.tgl : (item?.tgl ?? today),
			tglJthTempo: sameItem ? f.tglJthTempo : (item?.tglJthTempo ?? today),
			supplierId: item?.supplierId ?? '',
			namaSupplier: item?.namaSupplier ?? '',
			po: null,
			kotor: item?.totalKotor ?? 0,
			potongan: item?.totalPotongan ?? 0
		};
	});

	// What the form shows: the copied values (new: from the P.O picked; edit: as stored).
	const currId = $derived(item ? item.currId : (f.po?.currId ?? 'RP'));
	const rate = $derived(item ? item.currRate : Number(f.po?.rateRp ?? 0));
	const ppn = $derived(item ? item.ppn : Number(f.po?.ppn ?? 0));
	const biayaImpor = $derived(item ? item.biayaImpor : Number(f.po?.biayaImpor ?? 0));
	const potonganUM = $derived(item ? item.totalPotonganUM : Number(f.po?.totalNilaiUMB ?? 0));
	const t = $derived(computeFaktur({ currId, rate, ppn, kotor: f.kotor ?? 0, biayaImpor, potongan: f.potongan ?? 0, potonganUM }));

	/* --- Lookups ------------------------------------------------------------------------------- */
	let supOpen = $state(false);
	let supRows = $state<AfSupplier[]>([]);
	let poOpen = $state(false);
	let poRows = $state<AfPo[]>([]);
	let busy = $state<'' | 'supplier' | 'po'>('');
	async function openSupplier() {
		busy = 'supplier';
		try {
			if (supRows.length === 0) {
				const res = await fetch('/purchase/akuisisi-faktur/lookup?kind=supplier');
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
			const res = await fetch(`/purchase/akuisisi-faktur/lookup?kind=po&supplier=${encodeURIComponent(f.supplierId)}`);
			if (!res.ok) throw new Error(String(res.status));
			poRows = ((await res.json()) as AfPo[]).map((r) => ({ ...r, tgl: r.tgl.split('-').reverse().join('-') }));
			if (poRows.length === 0) toast.info('Supplier ini tidak punya P.O dengan PIB yang sudah di-approve.');
			else poOpen = true;
		} catch {
			toast.error('Gagal memuat daftar purchase order.');
		} finally {
			busy = '';
		}
	}

	/* --- Detail --------------------------------------------------------------------------------- */
	let generating = $state(false);
	let toggling = $state<string | null>(null);
	let toggleForm = $state<HTMLFormElement>();
	let toggleId = $state('');
	let removing = $state<AfDetail | null>(null);
	let confirmOpen = $state(false);
	let removeLoading = $state(false);
	let removeForm = $state<HTMLFormElement>();
	const totalTagihan = $derived(detail.reduce((a, d) => a + d.totalNilai, 0));
	const totalUM = $derived(detail.reduce((a, d) => a + (d.pilih ? d.nilaiUM : 0), 0));
	function toggle(d: AfDetail) {
		if (toggling) return;
		toggleId = d.id;
		toggling = d.id;
		queueMicrotask(() => toggleForm?.requestSubmit());
	}
	const after = (ok: string, done: () => void) => () => {
		return async ({ result }: { result: import('@sveltejs/kit').ActionResult }) => {
			done();
			if (result.type === 'success') {
				if (ok) toast.success(ok);
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	};
	const tglText = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(m) - 1]}-${y}`;
	};
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Akuisisi Faktur Pembelian' : `Faktur ${item?.buktiId} — ${item?.namaSupplier}`}</Dialog.Title>
			<Dialog.Description>
				{creating ? 'Pilih supplier dan P.O (PIB sudah di-approve). Simpan, lalu Generate Detail LBM.' : `P.O ${item?.orderReff} · ${formatNumber(detail.length)} dokumen`}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/afSave"
			use:enterToNext
			class="grid min-w-0 gap-5"
			use:enhance={({ cancel }) => {
				if (creating && (!f.supplierId || !f.po)) {
					toast.error(!f.supplierId ? 'Supplier wajib dipilih.' : 'Purchase Order wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						const id = (result.data as { afId?: string })?.afId;
						toast.success(creating ? 'Faktur dibuat. Silakan Generate Detail LBM.' : 'Faktur diperbarui.');
						const url = new URL(pageState.url);
						if (id) url.searchParams.set('af', id);
						if (creating) url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="afId" value={item?.id ?? ''} />
			<input type="hidden" name="supplierId" value={f.supplierId} />
			<input type="hidden" name="purchaseOrderId1" value={f.po?.purchaseOrderId1 ?? ''} />
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				<div class="grid min-w-0 gap-1.5">
					<Label for="af-bukti">No.Faktur# *</Label>
					<Input id="af-bukti" name="buktiId" value={item?.buktiId ?? ''} maxlength={25} required class="uppercase" />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="af-tgl">Tanggal *</Label>
					<DateField id="af-tgl" name="tgl" bind:value={f.tgl} required />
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
							<span class="truncate">{f.po ? f.po.orderId : 'Pilih P.O…'}</span>
							{#if busy === 'po'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
				{:else}
					{@render staticField('Supplier', `${item?.namaSupplier} (${item?.supplierId})`)}
					{@render staticField('Link Purchase Order', item?.orderReff ?? '')}
				{/if}
				{@render staticField('No. P.O.', item ? item.orderReff : (f.po?.orderId ?? ''))}
				{@render staticField('No. P.O. Pink', item ? item.buktiReff : (f.po?.orderReff ?? ''))}
				{@render staticField('Curr. ID#', currId)}
				{#if currId !== 'RP'}{@render staticField('Rate Rp.', formatNumber(t.currRate), true)}{/if}
				{@render staticField('% PPN', formatNumber(ppn), true)}
				<div class="grid min-w-0 gap-1.5">
					<Label for="af-jt">Tanggal Jth Tempo *</Label>
					<DateField id="af-jt" name="tglJthTempo" bind:value={f.tglJthTempo} required />
				</div>
				{@render staticField('Biaya Impor', formatNumber(biayaImpor), true)}
				<div class="grid min-w-0 gap-1.5">
					<Label for="af-kotor">Total Kotor *</Label>
					<MaskedNumberInput id="af-kotor" name="totalKotor" bind:value={f.kotor} decimals={2} maxIntegerDigits={13} allowNegative class="text-right" />
				</div>
				{#if creating}
					<div class="grid min-w-0 gap-1.5">
						<Label for="af-pot">Total Potongan</Label>
						<MaskedNumberInput id="af-pot" name="totalPotongan" bind:value={f.potongan} decimals={2} maxIntegerDigits={13} class="text-right" />
					</div>
				{:else}
					{@render staticField('Total Potongan', formatNumber(f.potongan ?? 0), true)}
				{/if}
				{@render staticField('Potongan UM', formatNumber(potonganUM), true)}
				{@render staticField('Total PPN', formatNumber(t.totalPPN), true)}
				{@render staticField('Total Netto', formatNumber(t.totalNetto), true)}
				<div class="grid min-w-0 gap-1.5 sm:col-span-2 lg:col-span-4">
					<Label for="af-ket">Keterangan *</Label>
					<Input id="af-ket" name="keterangan" value={item?.keterangan ?? AF_KETERANGAN} maxlength={100} required class="uppercase" />
				</div>
			</div>
			<div class="flex justify-end gap-2">
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={saving}>{creating ? 'Batal' : 'Tutup'}</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					{creating ? 'Simpan' : 'Simpan Header'}
				</Button>
			</div>
		</form>

		{#if item}
			<section class="grid min-w-0 gap-3">
				<div class="flex items-center justify-between gap-2 border-b pb-1.5">
					<h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Detail ({formatNumber(detail.length)})</h3>
					<form
						method="POST"
						action="?/afGenerate"
						use:enhance={() => {
							generating = true;
							return after('', () => (generating = false))();
						}}
					>
						<input type="hidden" name="afId" value={item.id} />
						<Button size="sm" type="submit" disabled={generating || detail.length > 0}>
							{#if generating}<LoaderCircle class="animate-spin" />{:else}<ListPlus />{/if} Generate Detail LBM
						</Button>
					</form>
				</div>
				<div class="max-h-[40vh] overflow-auto rounded-md border">
					<table class="w-full text-sm">
						<thead class="sticky top-0 bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">Dipilih ?</th>
								<th class="px-3 py-2 font-medium">LBM/LBK ID#</th>
								<th class="px-3 py-2 font-medium">Tanggal LBM</th>
								<th class="px-3 py-2 font-medium">Order Reff.#</th>
								<th class="px-3 py-2 font-medium">Reff. ID#</th>
								<th class="px-3 py-2 text-right font-medium">Nilai Kotor</th>
								<th class="px-3 py-2 text-right font-medium">Nilai Potongan</th>
								<th class="px-3 py-2 text-right font-medium">Nilai Netto</th>
								<th class="px-3 py-2 font-medium">Tipe</th>
								<th class="px-3 py-2 text-right font-medium">Total Tagihan</th>
								<th class="px-3 py-2 text-right font-medium">Nilai Uang Muka</th>
							</tr>
						</thead>
						<tbody>
							{#each detail as d (d.id)}
								<ContextMenu.Root>
									<ContextMenu.Trigger>
										{#snippet child({ props })}
											<tr {...props} class={['border-b last:border-0 hover:bg-muted/50', d.pilih && 'bg-primary/5']}>
												<td class="px-3 py-1.5">
													<input
														type="checkbox"
														class="size-4 cursor-pointer accent-primary"
														checked={d.pilih}
														disabled={toggling !== null}
														aria-label="Pilih {d.buktiId}"
														onclick={(e) => {
															e.preventDefault();
															toggle(d);
														}}
													/>
												</td>
												<td class="px-3 py-1.5 font-medium whitespace-nowrap">{d.buktiId}</td>
												<td class="px-3 py-1.5 whitespace-nowrap">{tglText(d.tgl)}</td>
												<td class="px-3 py-1.5 whitespace-nowrap">{d.orderReff}</td>
												<td class="px-3 py-1.5 whitespace-nowrap">{d.buktiReff}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.nilaiKotor)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.nilaiPot)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.nilaiNetto)}</td>
												<td class="px-3 py-1.5">{TIPE_DETAIL[d.tipeTrans] ?? d.tipeTrans}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.totalNilai)}</td>
												<td class="px-3 py-1.5 text-right tabular-nums">{formatNumber(d.nilaiUM)}</td>
											</tr>
										{/snippet}
									</ContextMenu.Trigger>
									<ContextMenu.Content>
										<ContextMenu.Item onSelect={() => toggle(d)}>{d.pilih ? 'Unselect' : 'Select'}</ContextMenu.Item>
										<ContextMenu.Item
											class="text-destructive"
											onSelect={() => {
												removing = d;
												confirmOpen = true;
											}}><Trash /> Delete</ContextMenu.Item
										>
									</ContextMenu.Content>
								</ContextMenu.Root>
							{:else}
								<tr><td colspan="11" class="px-3 py-6 text-center text-muted-foreground">Belum ada detail. Klik Generate Detail LBM.</td></tr>
							{/each}
						</tbody>
						{#if detail.length}
							<tfoot>
								<tr class="bg-muted/40 font-medium">
									<td class="px-3 py-2" colspan="9">Total</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(totalTagihan)}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(totalUM)}</td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>
				<p class="text-xs text-muted-foreground">
					Centang dokumen yang ditagih faktur ini — Total Kotor, Potongan UM, PPN dan Netto dihitung ulang. Klik kanan → Delete untuk membuang baris.
				</p>
			</section>
		{/if}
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
		if (r.supplierId !== f.supplierId) f.po = null;
		f.supplierId = r.supplierId;
		f.namaSupplier = r.namaSupplier;
	}}
/>

<LookupPickerDialog
	bind:open={poOpen}
	title="Purchase Order (PIB Approved)"
	rows={poRows}
	keyField="purchaseOrderId1"
	selectedKey={f.po?.purchaseOrderId1 ?? ''}
	allowClear={false}
	columns={[
		{ key: 'orderId', label: 'Order#' },
		{ key: 'tgl', label: 'Tanggal' },
		{ key: 'orderReff', label: 'Reff P.O. Pink' },
		{ key: 'ppn', label: '% PPN', class: 'text-right tabular-nums' },
		{ key: 'currId', label: 'Curr' },
		{ key: 'kontrakText', label: 'Total Kontrak', class: 'text-right tabular-nums' },
		{ key: 'lbmText', label: 'Total LBM', class: 'text-right tabular-nums' },
		{ key: 'lbkText', label: 'Total LBK', class: 'text-right tabular-nums' },
		{ key: 'umbText', label: 'Total UM', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.po = r;
		f.kotor = Number(r.totalNilaiLBM);
	}}
/>

{#if item}
	<form bind:this={toggleForm} method="POST" action="?/detailToggle" class="hidden" use:enhance={after('', () => (toggling = null))}>
		<input type="hidden" name="afId" value={item.id} />
		<input type="hidden" name="detailId" value={toggleId} />
	</form>
	<form
		bind:this={removeForm}
		method="POST"
		action="?/detailDelete"
		class="hidden"
		use:enhance={() => {
			removeLoading = true;
			return after('Baris detail dihapus.', () => {
				removeLoading = false;
				confirmOpen = false;
			})();
		}}
	>
		<input type="hidden" name="afId" value={item.id} />
		<input type="hidden" name="detailId" value={removing?.id ?? ''} />
	</form>
	<ConfirmDialog
		bind:open={confirmOpen}
		title="Yakin data ini mau dihapuskan?"
		description={removing ? `${removing.buktiId} (${TIPE_DETAIL[removing.tipeTrans] ?? removing.tipeTrans}) dibuang dari detail faktur ini; totalnya dihitung ulang.` : ''}
		confirmLabel="Hapus"
		cancelLabel="Batal"
		loading={removeLoading}
		onConfirm={() => removeForm?.requestSubmit()}
	/>
{/if}
