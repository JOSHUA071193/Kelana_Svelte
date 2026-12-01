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
	import { Textarea } from '$lib/components/ui/textarea';
	import { toast } from '$lib/components/ui/sonner';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { TIPE_PEMBAYARAN, type Customer, type CustomerLookups, type Option } from '$lib/types/customer';

	let { open = $bindable(false), item, lookups }: { open?: boolean; item: Customer | null; lookups: CustomerLookups } = $props();

	const creating = $derived(item === null);
	let loading = $state(false);

	type Picks = 'areaSales' | 'areaKirim' | 'custSegment' | 'custGroup' | 'custTipe' | 'tipeHarga' | 'tipePembayaran';
	type Bools = 'aktif' | 'statusBlok' | 'kontrolDueDate' | 'kontrolKreditLimit';
	type Nums = 'umurFaktur' | 'toleransiUmurFaktur' | 'totalKreditLimit';
	let picks = $state<Record<Picks, string>>({ areaSales: '', areaKirim: '', custSegment: '', custGroup: '', custTipe: '', tipeHarga: '', tipePembayaran: 'T' });
	let bools = $state<Record<Bools, boolean>>({ aktif: true, statusBlok: false, kontrolDueDate: false, kontrolKreditLimit: false });
	let nums = $state<Record<Nums, number | null>>({ umurFaktur: 0, toleransiUmurFaktur: 0, totalKreditLimit: 0 });

	/** A new customer starts like the old `New` rule: first code of each lookup, TUNAI, everything off. */
	$effect(() => {
		if (!open) return;
		const first = (o: Option[]) => o[0]?.value ?? '';
		picks = {
			areaSales: item?.areaSales ?? first(lookups.areaSales),
			areaKirim: item?.areaKirim ?? first(lookups.areaKirim),
			custSegment: item?.custSegment ?? first(lookups.custSegment),
			custGroup: item?.custGroup ?? first(lookups.custGroup),
			custTipe: item?.custTipe ?? first(lookups.custTipe),
			tipeHarga: item?.tipeHarga ?? first(lookups.tipeHarga),
			tipePembayaran: item?.tipePembayaran || 'T'
		};
		bools = {
			aktif: item?.aktif ?? true,
			statusBlok: item?.statusBlok ?? false,
			kontrolDueDate: item?.kontrolDueDate ?? false,
			kontrolKreditLimit: item?.kontrolKreditLimit ?? false
		};
		nums = { umurFaktur: item?.umurFaktur ?? 0, toleransiUmurFaktur: item?.toleransiUmurFaktur ?? 0, totalKreditLimit: item?.totalKreditLimit ?? 0 };
	});

	/** Current value even when the master no longer lists it (one old customer's Area Sales). */
	const withCurrent = (opts: Option[], v: string) => (v && !opts.some((o) => o.value === v) ? [...opts, { value: v, label: `${v} (tidak ada di master)` }] : opts);
	const v = (k: keyof Customer, fallback = '') => (item ? String(item[k] ?? '') : fallback);
</script>

{#snippet text(name: keyof Customer, label: string, max: number, opts: { fallback?: string; required?: boolean; upper?: boolean; lower?: boolean; wide?: boolean } = {})}
	<div class={['grid min-w-0 gap-1.5', opts.wide && 'sm:col-span-2']}>
		<Label for={`c-${name}`}>{label}</Label>
		<Input
			id={`c-${name}`}
			{name}
			value={v(name, opts.fallback)}
			maxlength={max}
			required={opts.required}
			class={opts.upper ? 'uppercase' : opts.lower ? 'lowercase' : ''}
		/>
	</div>
{/snippet}

{#snippet pick(name: Picks, label: string, options: Option[], wide = false)}
	{@const list = withCurrent(options, picks[name])}
	{@const current = list.find((o) => o.value === picks[name])?.label ?? 'Pilih…'}
	<div class={['grid min-w-0 gap-1.5', wide && 'sm:col-span-2']}>
		<Label for={`c-${name}`}>{label}</Label>
		<Select.Root type="single" {name} value={picks[name]} onValueChange={(x) => (picks[name] = x)}>
			<Select.Trigger id={`c-${name}`} class="w-full min-w-0" title={current}><span class="truncate">{current}</span></Select.Trigger>
			<Select.Content>
				{#each list as o (o.value)}
					<Select.Item value={o.value} label={o.label} />
				{/each}
			</Select.Content>
		</Select.Root>
	</div>
{/snippet}

{#snippet toggle(name: Bools, label: string)}
	<input type="hidden" {name} value={String(bools[name])} />
	<div class="flex min-w-0 items-center justify-between gap-2 self-end rounded-md border px-3 py-2">
		<Label for={`c-${name}`} class="truncate">{label}</Label>
		<Switch id={`c-${name}`} checked={bools[name]} onCheckedChange={(x) => (bools[name] = x)} />
	</div>
{/snippet}

{#snippet num(name: Nums, label: string, digits: number)}
	<div class="grid min-w-0 gap-1.5">
		<Label for={`c-${name}`}>{label}</Label>
		<MaskedNumberInput id={`c-${name}`} {name} bind:value={nums[name]} decimals={0} maxIntegerDigits={digits} class="text-right" />
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="grid-cols-1 sm:max-w-[min(1200px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Customer' : `Edit Customer ${item?.id}`}</Dialog.Title>
			<Dialog.Description>Nama, alamat, kota dan data pajak otomatis huruf besar; email huruf kecil.</Dialog.Description>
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
						toast.success(creating ? 'Customer ditambahkan.' : 'Customer diperbarui.');
						open = false;
						const focusId = (result.data as { focusId?: string })?.focusId;
						const url = new URL(pageState.url);
						url.searchParams.delete('page');
						if (focusId) {
							url.searchParams.set('focus', focusId);
						}
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
					await update({ reset: false });
				};
			}}
			class="grid gap-5"
		>
			<input type="hidden" name="id" value={item?.id ?? ''} />
			<input type="hidden" name="aktif" value={String(bools.aktif)} />

			<section class="grid gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">General</h3>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{#if creating}
						<div class="grid gap-1.5">
							<Label for="c-customerId">Customer ID</Label>
							<Input id="c-customerId" name="customerId" maxlength={25} class="uppercase placeholder:normal-case" placeholder="Otomatis (CUST0…)" title="Kosongkan untuk nomor otomatis" />
						</div>
					{:else}
						<div class="grid gap-1.5">
							<Label>Customer ID</Label>
							<div class="rounded-md border bg-muted px-3 py-2 text-sm font-medium">{item?.id}</div>
						</div>
					{/if}
					{@render text('prefixName', 'Prefix', 20, { fallback: 'TK.', required: true, upper: true })}
					{@render text('customerName', 'Nama Customer', 100, { required: true, upper: true, wide: true })}
				</div>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render text('customerAddress', 'Alamat', 250, { upper: true, wide: true })}
					{@render text('customerPostCode', 'Kode Pos', 7)}
					{@render text('kota', 'Kota / Kabupaten', 50, { upper: true })}
				</div>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render text('phone', 'Phone', 100)}
					{@render text('fax', 'Fax', 100)}
					{@render text('latitude', 'Latitude', 50)}
					{@render text('longitude', 'Longitude', 50)}
				</div>
				{#if !creating}
					<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
						<div class="grid gap-1.5">
							<Label>Salesman</Label>
							<div class="rounded-md border bg-muted px-3 py-2 text-sm">{item?.namaSalesman || '-'}</div>
						</div>
						<div class="flex items-center justify-between self-end rounded-md border px-3 py-2">
							<Label for="c-aktif">Status Aktif</Label>
							<Switch id="c-aktif" checked={bools.aktif} onCheckedChange={(x) => (bools.aktif = x)} />
						</div>
					</div>
				{/if}
			</section>

			<section class="grid gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Kontrol</h3>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render text('kodeFaktur', 'Kode Faktur', 3, { fallback: 'FAK', required: true, upper: true })}
					{@render num('umurFaktur', 'Top Faktur (hari)', 3)}
					{@render num('toleransiUmurFaktur', 'Toleransi Top Faktur', 10)}
					{@render num('totalKreditLimit', 'Total Kredit Limit', 15)}
				</div>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render toggle('statusBlok', 'Status Blok')}
					{@render toggle('kontrolDueDate', 'Kontrol Due Date')}
					{@render toggle('kontrolKreditLimit', 'Kontrol Kredit Limit')}
					{@render pick('tipePembayaran', 'Tipe Pembayaran', TIPE_PEMBAYARAN)}
				</div>
			</section>

			<section class="grid gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Pembayaran</h3>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render text('bankId1', 'Bank ID (1)', 10)}
					{@render text('bankAc1', 'Bank AC (1)', 20)}
					{@render text('bankId2', 'Bank ID (2)', 10)}
					{@render text('bankAc2', 'Bank AC (2)', 20)}
				</div>
			</section>

			<section class="grid gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Analisa</h3>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render pick('custGroup', 'Cust Group', lookups.custGroup, true)}
					{@render pick('custTipe', 'Cust Tipe', lookups.custTipe)}
					{@render pick('custSegment', 'Cust Segment', lookups.custSegment)}
					{@render pick('areaSales', 'Area Sales', lookups.areaSales)}
					{@render pick('areaKirim', 'Area Kirim', lookups.areaKirim)}
				</div>
			</section>

			<section class="grid gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Pajak</h3>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render text('customerTaxName', 'Nama Faktur Pajak', 100, { required: true, upper: true, wide: true })}
					{@render text('customerTaxAddress', 'Alamat Pajak', 150, { upper: true, wide: true })}
					{@render text('customerTaxPostCode', 'Kode Pos', 7, { upper: true })}
					{@render text('npwp', 'NPWP', 20, { fallback: '0000000000000000', required: true })}
					{@render text('noKtp', 'No. KTP', 25, { required: true })}
				</div>
			</section>

			<section class="grid gap-3">
				<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Others</h3>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{@render pick('tipeHarga', 'Tipe Harga', lookups.tipeHarga)}
					{@render text('customerGroup', 'Customer Group', 100, { fallback: '-' })}
					{@render text('customerEmail', 'Email', 50, { lower: true, wide: true })}
					{@render text('kontakPerson1', 'Kontak Person SJ', 100, { wide: true })}
					{@render text('kontakPerson2', 'Kontak Person (2)', 100, { wide: true })}
				</div>
				<div class="grid gap-3 sm:grid-cols-3">
					{#each [['keterangan1', 'Keterangan - 1'], ['keterangan2', 'Keterangan - 2'], ['keterangan3', 'Keterangan - 3']] as [name, label] (name)}
						<div class="grid gap-1.5">
							<Label for={`c-${name}`}>{label}</Label>
							<Textarea id={`c-${name}`} {name} value={v(name as keyof Customer)} maxlength={150} rows={2} />
						</div>
					{/each}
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
