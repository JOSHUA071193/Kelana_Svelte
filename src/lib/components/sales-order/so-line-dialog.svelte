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
	import { computeLine, DARI, type SoLine, type SoProduk } from '$lib/types/sales-order';

	/** One SO line (tSalesOrder2 createForm1 / editForm1): ITEM, QTY, POTONGAN and the live TOTAL. */
	let { open = $bindable(false), soId, line }: { open?: boolean; soId: string; line: SoLine | null } = $props();

	const creating = $derived(line === null);
	let saving = $state(false);

	let produk = $state<SoProduk | null>(null);
	let produkRows = $state<SoProduk[]>([]);
	let produkLoading = $state(false);
	let pickerOpen = $state(false);

	let qty = $state<number | null>(0);
	let pots = $state<(number | null)[]>([0, 0, 0, 0, 0]);
	let dari = $state<string[]>(['N', 'N', 'N', 'N']);

	/** A new line starts like the old `New` rule: everything 0, potongan 2–5 from NETTO. */
	$effect(() => {
		if (!open) return;
		produk = null;
		qty = line?.qty ?? 0;
		pots = line ? [line.pot1, line.pot2, line.pot3, line.pot4, line.pot5] : [0, 0, 0, 0, 0];
		dari = line ? [line.pot2Netto, line.pot3Netto, line.pot4Netto, line.pot5Netto] : ['N', 'N', 'N', 'N'];
		if (!line) loadProduk();
	});

	async function loadProduk() {
		produkLoading = true;
		try {
			const res = await fetch(`/sales/so/generate/lookup?kind=produk&so=${encodeURIComponent(soId)}`);
			if (!res.ok) throw new Error(String(res.status));
			produkRows = await res.json();
		} catch {
			toast.error('Gagal memuat daftar produk.');
			produkRows = [];
		} finally {
			produkLoading = false;
		}
	}

	const harga = $derived(line ? line.hrg : Number(produk?.hargaJual ?? 0));
	const total = $derived(
		computeLine({
			qty3: qty ?? 0,
			hrgKecil: harga,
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
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[92vh] grid-cols-1 overflow-y-auto sm:max-w-3xl">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Item' : `Edit Item ${line?.produkId}`}</Dialog.Title>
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
			<input type="hidden" name="soId" value={soId} />
			<input type="hidden" name="lineId" value={line?.id ?? ''} />
			<input type="hidden" name="idProduk" value={produk?.idProduk ?? ''} />
			{#each dari as d, i (i)}<input type="hidden" name={`pot${i + 2}Netto`} value={d} />{/each}

			<div class="grid gap-5 md:grid-cols-2">
				<div class="grid content-start gap-5">
					<section class="grid gap-3">
						<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Item</h3>
						{#if creating}
							<div class="grid min-w-0 gap-1.5">
								<Label>Produk ID# *</Label>
								<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={produkLoading} onclick={() => (pickerOpen = true)}>
									<span class="truncate">{produk ? `${produk.produkId} — ${produk.namaProduk}` : produkLoading ? 'Memuat produk…' : 'Pilih produk…'}</span>
									<Search class="opacity-60" />
								</Button>
							</div>
						{:else}
							{@render staticField('Produk ID#', line?.produkId ?? '')}
						{/if}
						{@render staticField('Nama Produk', line?.namaProduk ?? produk?.namaProduk ?? '')}
						{@render staticField('Harga Jual', formatNumber(harga), true)}
					</section>
					<section class="grid gap-3">
						<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Qty</h3>
						<div class="grid gap-3 sm:grid-cols-2">
							<div class="grid min-w-0 gap-1.5">
								<Label for="sol-qty">Qty * {#if line?.satKecil || produk?.satKecil}<span class="font-normal text-muted-foreground">({line?.satKecil ?? produk?.satKecil})</span>{/if}</Label>
								<MaskedNumberInput id="sol-qty" name="qty3" bind:value={qty} decimals={0} maxIntegerDigits={12} class="text-right" />
							</div>
							{@render staticField('Saldo Gudang Utama', line ? formatNumber(line.sisaStokAkhir) : 'dihitung saat simpan', !!line)}
						</div>
					</section>
					<section class="grid gap-3">
						<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Total</h3>
						<div class="grid gap-3 sm:grid-cols-2">
							{@render staticField('Total Qty', formatNumber(total.qty), true)}
							{@render staticField('Kotor', formatNumber(total.kotor), true)}
							{@render staticField('Potongan', formatNumber(total.pot), true)}
							{@render staticField('Netto', formatNumber(total.netto), true)}
						</div>
					</section>
				</div>
				<section class="grid content-start gap-3">
					<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Potongan</h3>
					{#each [0, 1, 2, 3, 4] as i (i)}
						<div class="grid grid-cols-[1fr_auto] items-end gap-3">
							<div class="grid min-w-0 gap-1.5">
								<Label for={`sol-pot${i + 1}`}>% Pot ({i + 1})</Label>
								<MaskedNumberInput id={`sol-pot${i + 1}`} name={`pot${i + 1}`} bind:value={pots[i]} decimals={2} maxIntegerDigits={3} class="text-right" />
							</div>
							{#if i > 0}
								<div class="grid gap-1.5">
									<Label>Dari</Label>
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
	rows={produkRows}
	keyField="idProduk"
	selectedKey={produk?.idProduk ?? ''}
	allowClear={false}
	columns={[
		{ key: 'produkId', label: 'Produk ID' },
		{ key: 'namaProduk', label: 'Nama Produk' },
		{ key: 'namaPrinsipal', label: 'Prinsipal' },
		{ key: 'satKecil', label: 'Satuan' },
		{ key: 'harga', label: 'Harga Jual', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => (produk = r)}
/>
