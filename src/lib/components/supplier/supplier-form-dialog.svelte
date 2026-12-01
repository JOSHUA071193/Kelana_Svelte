<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Switch } from '$lib/components/ui/switch';
	import { toast } from '$lib/components/ui/sonner';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import {
		STATUS_EKSPEDISI,
		STATUS_PAJAK,
		TIPE_PEMBAYARAN,
		YA_TIDAK,
		type Option,
		type Supplier,
		type SupplierLookups
	} from '$lib/types/supplier';

	let { open = $bindable(false), item, lookups }: { open?: boolean; item: Supplier | null; lookups: SupplierLookups } = $props();

	const creating = $derived(item === null);
	let loading = $state(false);

	type Picks = 'currId' | 'flagNpwp' | 'paymentTipe' | 'prinsipalId' | 'statusEkspedisi' | 'tanggunganEkspedisi';
	type Nums =
		| 'topHari' | 'pctPot' | 'kreditLimit'
		| 'hargaEkspedisiM3' | 'hargaEkspedisiKg' | 'hargaEkspedisiKoli'
		| 'hargaVolume1' | 'hargaVolume2' | 'hargaCountainer1' | 'hargaCountainer2';
	const NUMS: Nums[] = ['topHari', 'pctPot', 'kreditLimit', 'hargaEkspedisiM3', 'hargaEkspedisiKg', 'hargaEkspedisiKoli', 'hargaVolume1', 'hargaVolume2', 'hargaCountainer1', 'hargaCountainer2'];

	let picks = $state<Record<Picks, string>>({ currId: '', flagNpwp: '1', paymentTipe: 'B', prinsipalId: '', statusEkspedisi: 'Y', tanggunganEkspedisi: 'N' });
	let nums = $state<Record<Nums, number | null>>(Object.fromEntries(NUMS.map((k) => [k, 0])) as Record<Nums, number | null>);
	let aktif = $state(true);

	/** A new supplier starts like the old `New` rule: TOP 30, PKP, BANK, EKSPEDISI, default currency. */
	$effect(() => {
		if (!open) return;
		picks = {
			currId: item?.currId || lookups.currency[0]?.value || '',
			flagNpwp: item?.flagNpwp || '1',
			paymentTipe: item?.paymentTipe || 'B',
			prinsipalId: item?.prinsipalId ?? '',
			statusEkspedisi: item?.statusEkspedisi || 'Y',
			tanggunganEkspedisi: item?.tanggunganEkspedisi || 'N'
		};
		nums = Object.fromEntries(NUMS.map((k) => [k, item ? item[k] : k === 'topHari' ? 30 : 0])) as Record<Nums, number | null>;
		aktif = item?.aktif ?? true;
	});

	/** The stored code even when the master no longer lists it. */
	const withCurrent = (opts: Option[], v: string) => (v && !opts.some((o) => o.value === v) ? [...opts, { value: v, label: `${v} (tidak ada di master)` }] : opts);
	const v = (k: keyof Supplier) => (item ? String(item[k] ?? '') : '');
</script>

{#snippet text(name: keyof Supplier, label: string, max: number, opts: { required?: boolean; upper?: boolean; wide?: boolean; type?: string } = {})}
	<div class={['grid min-w-0 gap-1.5', opts.wide && 'sm:col-span-2']}>
		<Label for={`s-${name}`}>{label}{opts.required ? ' *' : ''}</Label>
		<Input id={`s-${name}`} {name} type={opts.type ?? 'text'} value={v(name)} maxlength={max} required={opts.required} class={opts.upper ? 'uppercase' : ''} />
	</div>
{/snippet}

{#snippet pick(name: Picks, label: string, options: Option[], wide = false)}
	{@const list = withCurrent(options, picks[name])}
	{@const current = list.find((o) => o.value === picks[name])?.label ?? 'Pilih…'}
	<div class={['grid min-w-0 gap-1.5', wide && 'sm:col-span-2']}>
		<Label for={`s-${name}`}>{label} *</Label>
		<Select.Root type="single" {name} value={picks[name]} onValueChange={(x) => (picks[name] = x)}>
			<Select.Trigger id={`s-${name}`} class="w-full min-w-0" title={current}><span class="truncate">{current}</span></Select.Trigger>
			<Select.Content>
				{#each list as o (o.value)}
					<Select.Item value={o.value} label={o.label} />
				{/each}
			</Select.Content>
		</Select.Root>
	</div>
{/snippet}

{#snippet num(name: Nums, label: string, decimals: number, digits: number)}
	<div class="grid min-w-0 gap-1.5">
		<Label for={`s-${name}`}>{label}</Label>
		<MaskedNumberInput id={`s-${name}`} {name} bind:value={nums[name]} {decimals} maxIntegerDigits={digits} class="text-right" />
	</div>
{/snippet}

{#snippet heading(title: string, note = '')}
	<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
		{title}{#if note}<span class="ml-2 font-normal normal-case">{note}</span>{/if}
	</h3>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[92vh] grid-cols-1 overflow-y-auto sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Supplier' : `Edit Supplier ${item?.id}`}</Dialog.Title>
			<Dialog.Description>Supplier#, nama, alamat, kota dan Nama PIC otomatis huruf besar. Tanda * wajib diisi.</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action="?/save"
			use:enterToNext
			use:enhance={() => {
				loading = true;
				return async ({ result, update }) => {
					loading = false;
					if (result.type === 'success') {
						toast.success(creating ? 'Supplier ditambahkan.' : 'Supplier diperbarui.');
						open = false;
						const focusId = (result.data as { focusId?: string })?.focusId;
						const url = new URL(pageState.url);
						url.searchParams.delete('page');
						if (focusId) url.searchParams.set('focus', focusId);
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
					await update({ reset: false });
				};
			}}
			class="grid min-w-0 gap-5"
		>
			<input type="hidden" name="editId" value={item?.id ?? ''} />
			<input type="hidden" name="aktif" value={String(aktif)} />

			<section class="grid gap-3">
				{@render heading('General')}
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{#if creating}
						{@render text('id', 'Supplier#', 25, { required: true, upper: true })}
					{:else}
						<div class="grid min-w-0 gap-1.5">
							<Label>Supplier#</Label>
							<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm">{item?.id}</div>
						</div>
					{/if}
					{@render text('namaSupplier', 'Nama Supplier', 100, { required: true, upper: true, wide: true })}
					{@render pick('currId', 'Mata Uang', lookups.currency)}
					{@render text('alamat', 'Alamat', 150, { required: true, upper: true, wide: true })}
					{@render text('kota', 'Kota', 150, { required: true, upper: true, wide: true })}
					{@render text('telpon', 'Telpon', 25)}
					{@render text('fax', 'Fax', 25)}
					{@render num('topHari', 'Umur Tagihan (hari)', 0, 4)}
					{#if !creating}
						<div class="flex min-w-0 items-center justify-between gap-2 self-end rounded-md border px-3 py-2">
							<Label for="s-aktif" class="truncate">Status Aktif</Label>
							<Switch id="s-aktif" checked={aktif} onCheckedChange={(x) => (aktif = x)} />
						</div>
					{/if}
				</div>
			</section>

			<section class="grid gap-3">
				{@render heading('Pajak')}
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render pick('flagNpwp', 'Status Pajak', STATUS_PAJAK)}
					{@render text('npwp', 'NPWP', 20, { required: true })}
					{@render pick('paymentTipe', 'Tipe Pembayaran', TIPE_PEMBAYARAN)}
				</div>
			</section>

			<section class="grid gap-3">
				{@render heading('Others')}
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render pick('prinsipalId', 'Untuk Prinsipal', lookups.prinsipal, true)}
					{@render text('email', 'Email', 100, { wide: true, type: 'email' })}
					{@render text('namaPimpinan', 'Nama PIC', 50, { upper: true, wide: true })}
					{@render num('pctPot', '% Pot. Pembelian', 2, 3)}
					{@render num('kreditLimit', 'Kredit Limit', 0, 12)}
					{@render pick('statusEkspedisi', 'Status Ekspedisi', STATUS_EKSPEDISI)}
				</div>
			</section>

			<!-- Like the old form, a hidden section keeps its values and still saves them. -->
			<section class={['grid gap-3', picks.paymentTipe !== 'B' && 'hidden']}>
				{@render heading('Pembayaran', '(tampil bila Tipe Pembayaran BANK)')}
				{#each [1, 2, 3] as i (i)}
					<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
						{@render text(`bank${i}` as keyof Supplier, `Bank (${i})`, 50)}
						{@render text(`ac${i}` as keyof Supplier, `A/C (${i})`, 25)}
						{@render text(`an${i}` as keyof Supplier, `A/N (${i})`, 50, { wide: true })}
					</div>
				{/each}
			</section>

			<section class={['grid gap-3', picks.statusEkspedisi !== 'Y' && 'hidden']}>
				{@render heading('Ekspedisi', '(tampil bila Status Ekspedisi EKSPEDISI)')}
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render pick('tanggunganEkspedisi', 'Tanggungan Supplier ?', YA_TIDAK)}
					{@render num('hargaEkspedisiM3', 'Harga Ekspedisi M3', 0, 10)}
					{@render num('hargaEkspedisiKg', 'Harga Ekspedisi Kg', 0, 10)}
					{@render num('hargaEkspedisiKoli', 'Harga Ekspedisi Koli', 0, 10)}
					{@render num('hargaVolume1', 'Harga Volume-1', 0, 10)}
					{@render num('hargaVolume2', 'Harga Volume-2', 0, 10)}
					{@render num('hargaCountainer1', 'Harga Countainer-1', 0, 10)}
					{@render num('hargaCountainer2', 'Harga Countainer-2', 0, 10)}
				</div>
			</section>

			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={loading}>Batal</Button>
				<Button type="submit" disabled={loading}>
					{#if loading}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
