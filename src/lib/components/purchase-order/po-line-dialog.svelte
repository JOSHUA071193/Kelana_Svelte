<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import { computePoLine, DARI, type PoLine } from '$lib/types/purchase-order';

	/**
	 * One P.O line (tPurchaseOrder2 editForm1): ITEM and QTY come from the PO Pink and are read-only;
	 * POTONGAN (1, 2 and where 2 is taken from) changes, with the live TOTAL.
	 */
	let { open = $bindable(false), poId, line }: { open?: boolean; poId: string; line: PoLine | null } = $props();

	let saving = $state(false);
	let pot1 = $state<number | null>(0);
	let pot2 = $state<number | null>(0);
	let dari = $state('N');

	$effect(() => {
		if (!open || !line) return;
		pot1 = line.pot1;
		pot2 = line.pot2;
		dari = line.pot2Netto;
	});

	const total = $derived(line ? computePoLine(line.qty, line.hrg, pot1 ?? 0, pot2 ?? 0, dari) : { kotor: 0, pot: 0, netto: 0 });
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
			<Dialog.Title>Edit Item {line?.produkId}</Dialog.Title>
			<Dialog.Description>Kotor, potongan dan netto dihitung otomatis seperti di COT.</Dialog.Description>
		</Dialog.Header>
		{#if line}
			<form
				method="POST"
				action="?/lineSave"
				class="grid min-w-0 gap-5"
				use:enhance={() => {
					saving = true;
					return async ({ result }) => {
						saving = false;
						if (result.type === 'success') {
							toast.success('Item diperbarui.');
							open = false;
							await invalidateAll();
						} else if (result.type === 'failure') {
							toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
						}
					};
				}}
			>
				<input type="hidden" name="poId" value={poId} />
				<input type="hidden" name="lineId" value={line.id} />
				<input type="hidden" name="pot2Netto" value={dari} />

				<div class="grid gap-5 md:grid-cols-2">
					<div class="grid content-start gap-5">
						<section class="grid gap-3">
							<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Item</h3>
							{@render staticField('Produk ID#', line.produkId)}
							{@render staticField('Nama Produk', line.namaProduk)}
							<div class="grid gap-3 sm:grid-cols-2">
								{@render staticField('Satuan Kecil', line.satKecil)}
								{@render staticField('Harga Beli', formatNumber(line.hrg), true)}
							</div>
						</section>
						<section class="grid gap-3">
							<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Total</h3>
							<div class="grid gap-3 sm:grid-cols-2">
								{@render staticField('Total Qty', formatNumber(line.qty), true)}
								{@render staticField('Kotor', formatNumber(total.kotor), true)}
								{@render staticField('Potongan', formatNumber(total.pot), true)}
								{@render staticField('Netto', formatNumber(total.netto), true)}
							</div>
						</section>
					</div>
					<div class="grid content-start gap-5">
						<section class="grid gap-3">
							<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Qty</h3>
							{@render staticField(`Qty (Kecil)${line.satKecil ? ` — ${line.satKecil}` : ''}`, formatNumber(line.qty), true)}
						</section>
						<section class="grid gap-3">
							<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Potongan</h3>
							<div class="grid grid-cols-[1fr_auto] items-end gap-3">
								<div class="grid min-w-0 gap-1.5">
									<Label for="pol-pot1">% Pot (1)</Label>
									<MaskedNumberInput id="pol-pot1" name="pot1" bind:value={pot1} decimals={2} maxIntegerDigits={3} class="text-right" />
								</div>
								<div class="w-28 pb-2 text-xs text-muted-foreground">dari BRUTO</div>
							</div>
							<div class="grid grid-cols-[1fr_auto] items-end gap-3">
								<div class="grid min-w-0 gap-1.5">
									<Label for="pol-pot2">% Pot (2)</Label>
									<MaskedNumberInput id="pol-pot2" name="pot2" bind:value={pot2} decimals={2} maxIntegerDigits={3} class="text-right" />
								</div>
								<div class="grid gap-1.5">
									<Label>Dari</Label>
									<Select.Root type="single" value={dari} onValueChange={(v) => (dari = v)}>
										<Select.Trigger class="w-28">{dariLabel(dari)}</Select.Trigger>
										<Select.Content>
											{#each DARI as o (o.value)}<Select.Item value={o.value} label={o.label} />{/each}
										</Select.Content>
									</Select.Root>
								</div>
							</div>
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
		{/if}
	</Dialog.Content>
</Dialog.Root>
