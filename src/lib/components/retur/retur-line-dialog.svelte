<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import { formatNumber } from '$lib/format';
	import { computeRetur, DARI, type Option, type ReturLine, type ReturProduk } from '$lib/types/retur';

	/** One retur item (tSalesRetur2 createForm1 / editForm1): GENERAL, TOTAL, QTY and POTONGAN. */
	let { open = $bindable(false), sjId, line, gudang }: { open?: boolean; sjId: string; line: ReturLine | null; gudang: Option[] } = $props();

	const creating = $derived(line === null);
	let saving = $state(false);
	let produk = $state<ReturProduk | null>(null);
	let rows = $state<ReturProduk[]>([]);
	let loading = $state(false);
	let pickerOpen = $state(false);

	let gudangId = $state('');
	let qty1 = $state<number | null>(0);
	let qty3 = $state<number | null>(0);
	let pots = $state<(number | null)[]>([0, 0, 0, 0, 0]);
	let dari = $state<string[]>(['N', 'N', 'N', 'N']);

	$effect(() => {
		if (!open) return;
		produk = null;
		gudangId = line?.gudangId ?? (gudang.length === 1 ? gudang[0].value : '');
		qty1 = line?.qty1 ?? 0;
		qty3 = line?.qty3 ?? 0;
		pots = line ? [line.pot1, line.pot2, line.pot3, line.pot4, line.pot5] : [0, 0, 0, 0, 0];
		dari = line ? [line.pot2Netto, line.pot3Netto, line.pot4Netto, line.pot5Netto] : ['N', 'N', 'N', 'N'];
		if (!line) load();
	});

	async function load() {
		loading = true;
		try {
			const res = await fetch(`/sales/retur/lookup?kind=produk&sj=${encodeURIComponent(sjId)}`);
			if (!res.ok) throw new Error(String(res.status));
			rows = await res.json();
		} catch {
			toast.error('Gagal memuat daftar produk.');
			rows = [];
		} finally {
			loading = false;
		}
	}

	const info = $derived(
		line
			? { satBesar: line.satBesar, satKecil: line.satKecil, isiBesar: line.isiBesar, hrgBesar: line.hrgBesar, hrgKecil: line.hrgKecil, nama: line.namaProduk }
			: produk
				? {
						satBesar: produk.satBesar,
						satKecil: produk.satKecil,
						isiBesar: Number(produk.isiBesar) || 1,
						hrgBesar: Number(produk.hargaBesar),
						hrgKecil: Number(produk.hargaKecil),
						nama: produk.namaProduk
					}
				: { satBesar: '', satKecil: '', isiBesar: 1, hrgBesar: 0, hrgKecil: 0, nama: '' }
	);
	const total = $derived(
		computeRetur({
			qty1: qty1 ?? 0,
			qty3: qty3 ?? 0,
			isiBesar: info.isiBesar,
			hrgBesar: info.hrgBesar,
			hrgKecil: info.hrgKecil,
			pot1: pots[0] ?? 0,
			pot2: pots[1] ?? 0,
			pot3: pots[2] ?? 0,
			pot4: pots[3] ?? 0,
			pot5: pots[4] ?? 0,
			pot2Netto: dari[0],
			pot3Netto: dari[1],
			pot4Netto: dari[2],
			pot5Netto: dari[3]
		})
	);
	const dariLabel = (v: string) => DARI.find((o) => o.value === v)?.label ?? v;
	const gudangLabel = $derived(gudang.find((o) => o.value === gudangId)?.label ?? (gudangId || 'Pilih gudang…'));
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

{#snippet heading(text: string)}
	<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{text}</h3>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[92vh] grid-cols-1 overflow-y-auto sm:max-w-3xl">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Item Retur' : `Edit Item ${line?.produkId}`}</Dialog.Title>
			<Dialog.Description>Kotor, potongan dan netto dihitung otomatis seperti di COT.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/lineSave"
			class="grid min-w-0 gap-5"
			use:enhance={({ cancel }) => {
				if (creating && !produk) {
					toast.error('Produk wajib dipilih.');
					cancel();
					return;
				}
				if (!gudangId) {
					toast.error('Masuk Gudang wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success(creating ? 'Item ditambahkan.' : 'Item diperbarui.');
						open = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="sjId" value={sjId} />
			<input type="hidden" name="lineId" value={line?.id ?? ''} />
			<input type="hidden" name="idProduk" value={produk?.idProduk ?? ''} />
			<input type="hidden" name="gudangId" value={gudangId} />
			{#each dari as d, i (i)}<input type="hidden" name={`pot${i + 2}Netto`} value={d} />{/each}

			<div class="grid gap-5 md:grid-cols-2">
				<div class="grid content-start gap-5">
					<section class="grid gap-3">
						{@render heading('General')}
						{#if creating}
							<div class="grid min-w-0 gap-1.5">
								<Label>Produk ID# *</Label>
								<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={loading} onclick={() => (pickerOpen = true)}>
									<span class="truncate">{produk ? `${produk.produkId} — ${produk.namaProduk}` : loading ? 'Memuat produk…' : 'Pilih produk…'}</span>
									<Search class="opacity-60" />
								</Button>
							</div>
						{:else}
							{@render staticField('Produk ID#', line?.produkId ?? '')}
						{/if}
						{@render staticField('Nama Produk', info.nama)}
						<div class="grid gap-3 sm:grid-cols-3">
							{@render staticField('Satuan Besar', info.satBesar)}
							{@render staticField('Satuan Kecil', info.satKecil)}
							{@render staticField('Isi Besar', formatNumber(info.isiBesar), true)}
						</div>
						<div class="grid gap-3 sm:grid-cols-2">
							{@render staticField('Harga Terbesar', formatNumber(info.hrgBesar), true)}
							{@render staticField('Harga Terkecil', formatNumber(info.hrgKecil), true)}
						</div>
					</section>
					<section class="grid gap-3">
						{@render heading('Total')}
						<div class="grid gap-3 sm:grid-cols-2">
							{@render staticField('Total Qty', formatNumber(total.qty), true)}
							{@render staticField('Total Kotor', formatNumber(total.kotor), true)}
							{@render staticField('Total Potongan', formatNumber(total.pot), true)}
							{@render staticField('Total Netto', formatNumber(total.netto), true)}
						</div>
					</section>
				</div>
				<div class="grid content-start gap-5">
					<section class="grid gap-3">
						{@render heading('Qty')}
						<div class="grid min-w-0 gap-1.5">
							<Label>Masuk Gudang# *</Label>
							<Select.Root type="single" value={gudangId} onValueChange={(v) => (gudangId = v)}>
								<Select.Trigger class="w-full min-w-0"><span class="truncate">{gudangLabel}</span></Select.Trigger>
								<Select.Content>
									{#each gudang as o (o.value)}<Select.Item value={o.value} label={o.label} />{:else}<div class="px-2 py-1.5 text-sm text-muted-foreground">
											Belum ada gudang RETUR-BJ yang aktif.
										</div>{/each}
								</Select.Content>
							</Select.Root>
						</div>
						<div class="grid gap-3 sm:grid-cols-2">
							<div class="grid min-w-0 gap-1.5">
								<Label for="rl-qty1">Qty (Besar) {#if info.satBesar}<span class="font-normal text-muted-foreground">({info.satBesar})</span>{/if}</Label>
								<MaskedNumberInput id="rl-qty1" name="qty1" bind:value={qty1} decimals={0} maxIntegerDigits={12} class="text-right" />
							</div>
							<div class="grid min-w-0 gap-1.5">
								<Label for="rl-qty3">Qty (Kecil) {#if info.satKecil}<span class="font-normal text-muted-foreground">({info.satKecil})</span>{/if}</Label>
								<MaskedNumberInput id="rl-qty3" name="qty3" bind:value={qty3} decimals={0} maxIntegerDigits={12} class="text-right" />
							</div>
						</div>
					</section>
					<section class="grid gap-3">
						{@render heading('Potongan')}
						{#each [0, 1, 2, 3, 4] as i (i)}
							<div class="grid grid-cols-[1fr_auto] items-end gap-3">
								<div class="grid min-w-0 gap-1.5">
									<Label for={`rl-pot${i + 1}`}>% Pot-{i + 1}</Label>
									<MaskedNumberInput id={`rl-pot${i + 1}`} name={`pot${i + 1}`} bind:value={pots[i]} decimals={2} maxIntegerDigits={3} class="text-right" />
								</div>
								{#if i > 0}
									<div class="grid gap-1.5">
										<Label>Netto/Bruto ?</Label>
										<Select.Root type="single" value={dari[i - 1]} onValueChange={(v) => (dari[i - 1] = v)}>
											<Select.Trigger class="w-28">{dariLabel(dari[i - 1])}</Select.Trigger>
											<Select.Content>
												{#each DARI as o (o.value)}<Select.Item value={o.value} label={o.label} />{/each}
											</Select.Content>
										</Select.Root>
									</div>
								{:else}
									<div class="w-28 pb-2 text-xs text-muted-foreground">dari BRUTO</div>
								{/if}
							</div>
						{/each}
					</section>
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
	bind:open={pickerOpen}
	title="Pilih Produk"
	{rows}
	keyField="idProduk"
	selectedKey={produk?.idProduk ?? ''}
	allowClear={false}
	columns={[
		{ key: 'produkId', label: 'Produk ID' },
		{ key: 'namaProduk', label: 'Nama Produk' },
		{ key: 'satBesar', label: 'Sat. Besar' },
		{ key: 'satKecil', label: 'Sat. Kecil' },
		{ key: 'harga', label: 'Harga Jual', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => (produk = r)}
/>
