<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { Textarea } from '$lib/components/ui/textarea';
	import { toast } from '$lib/components/ui/sonner';
	import DateField from '$lib/components/shared/date-field.svelte';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import { formatNumber } from '$lib/format';
	import { todayIso } from '$lib/field-format';
	import { GL, PEMINDAHBUKUAN, toRp, type GlAccount, type GlJurnal, type GlKind, type GlParty } from '$lib/types/gl-jurnal';

	/**
	 * createForm1 / editForm1 of the journal's header. Memorial has only Tanggal and Keterangan.
	 * A Kas / Bank journal picks its Jenis Transaksi, account and (Piutang / Hutang) party once;
	 * the lawan of a Pemindahbukuan is a kas / bank account in the same currency.
	 */
	let {
		open = $bindable(false),
		item,
		kind,
		defaultAccount
	}: { open?: boolean; item: GlJurnal | null; kind: GlKind; defaultAccount: GlAccount | null } = $props();

	const meta = $derived(GL[kind]);
	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({
		jenis: '',
		tgl: '',
		accountId: '',
		accountName: '',
		currId: 'RP',
		rate: 1 as number | null,
		partyId: '',
		partyName: '',
		lawanId: '',
		lawanName: '',
		nilai: 0 as number | null,
		keterangan: ''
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
		// The old New rule: 1. PEMINDAHBUKUAN, the first KAS / BANK account, rate 1, amounts 0.
		f = {
			jenis: item?.jenisTransaksi ?? meta.jenisOptions[0],
			tgl: item?.tgl ?? todayIso(),
			accountId: item?.accountId ?? defaultAccount?.accountNo ?? '',
			accountName: item?.accountName ?? defaultAccount?.accountName ?? '',
			currId: item?.currId ?? defaultAccount?.currId ?? 'RP',
			rate: item?.rateRp ?? 1,
			partyId: item?.partyId ?? '',
			partyName: item?.partyName ?? '',
			lawanId: item && item.lawanId !== '-' ? item.lawanId : '',
			lawanName: item && item.lawanId !== '-' ? item.lawanName : '',
			nilai: item?.nilai ?? 0,
			keterangan: item?.keterangan ?? ''
		};
	});
	const isPindah = $derived(f.jenis === PEMINDAHBUKUAN);
	const isSettle = $derived(f.jenis === meta.settleJenis);
	const rp = $derived(toRp(f.currId, f.nilai ?? 0, f.rate ?? 1));

	type Which = 'kasbank' | 'lawan' | 'party';
	let kbOpen = $state(false);
	let lawanOpen = $state(false);
	let partyOpen = $state(false);
	let kasBanks = $state<GlAccount[]>([]);
	let lawans = $state<GlAccount[]>([]);
	let lawanCurr = $state('');
	let parties = $state<GlParty[]>([]);
	let busy = $state<Which | ''>('');
	async function fetchRows<T>(which: Which, query: string): Promise<T[] | null> {
		busy = which;
		try {
			const res = await fetch(`${meta.path}/lookup?kind=${query}`);
			if (!res.ok) throw new Error(String(res.status));
			return (await res.json()) as T[];
		} catch {
			toast.error('Gagal memuat daftar.');
			return null;
		} finally {
			busy = '';
		}
	}
	async function pick(which: Which) {
		if (which === 'kasbank' && kasBanks.length === 0) kasBanks = (await fetchRows<GlAccount>(which, 'kasbank')) ?? [];
		if (which === 'party' && parties.length === 0) parties = (await fetchRows<GlParty>(which, 'party')) ?? [];
		if (which === 'lawan' && (lawans.length === 0 || lawanCurr !== f.currId)) {
			lawans = ((await fetchRows<GlAccount>(which, `lawan&curr=${encodeURIComponent(f.currId)}`)) ?? []).filter((a) => a.accountNo !== f.accountId);
			lawanCurr = f.currId;
		}
		if (which === 'kasbank') kbOpen = true;
		else if (which === 'lawan') lawanOpen = true;
		else partyOpen = true;
	}
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

{#snippet picker(label: string, text: string, placeholder: string, which: Which)}
	<div class="grid min-w-0 gap-1.5 sm:col-span-2">
		<Label>{label}</Label>
		<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy !== ''} onclick={() => pick(which)}>
			<span class="truncate">{text || placeholder}</span>
			{#if busy === which}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
		</Button>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title>{creating ? `Tambah ${meta.title}` : `${meta.title} — ${item?.noVoucher}`}</Dialog.Title>
			<Dialog.Description>
				{creating ? 'No Voucher# dibuat saat disimpan.' : 'Detail jurnal diisi lewat klik kanan → Detail.'}
			</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/save"
			use:enterToNext
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				let missing = '';
				if (meta.dir) {
					if (creating && !f.accountId) missing = `${meta.accountLabel} wajib dipilih.`;
					else if (isPindah && !f.lawanId) missing = 'Account ID Lawan wajib dipilih.';
					else if (creating && isSettle && !f.partyId) missing = `Jangan lupa masukkan kode ${meta.party} ID`;
					else if (meta.accountType === 'BANK' && f.currId !== 'RP' && (f.rate ?? 0) <= 1) missing = 'Jangan lupa masukkan Currency Rate Rp.';
				}
				if (missing) {
					toast.error(missing);
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success(creating ? 'Jurnal dibuat. Tambahkan detailnya lewat klik kanan → Detail.' : 'Jurnal diperbarui.');
						open = false;
						const url = new URL(pageState.url);
						if (creating) url.searchParams.delete('page');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={item?.id ?? ''} />
			<input type="hidden" name="jenisTransaksi" value={f.jenis} />
			<input type="hidden" name="accountId" value={f.accountId} />
			<input type="hidden" name="partyId" value={isSettle ? f.partyId : ''} />
			<input type="hidden" name="lawanId" value={isPindah ? f.lawanId : ''} />
			<div class="grid gap-3 sm:grid-cols-2">
				{#if meta.dir}
					{#if creating}
						<div class="grid min-w-0 gap-1.5 sm:col-span-2">
							<Label>Jenis Transaksi *</Label>
							<div class="flex flex-wrap gap-1 rounded-md border p-1" role="radiogroup">
								{#each meta.jenisOptions as j (j)}
									<button
										type="button"
										role="radio"
										aria-checked={f.jenis === j}
										class={['flex-1 rounded px-2 py-1 text-sm whitespace-nowrap', f.jenis === j ? 'bg-primary text-primary-foreground' : 'hover:bg-muted']}
										onclick={() => (f.jenis = j)}>{j}</button
									>
								{/each}
							</div>
						</div>
						{@render picker(`${meta.accountLabel} *`, f.accountId ? `${f.accountId} — ${f.accountName}` : '', `Pilih ${meta.accountType?.toLowerCase()}…`, 'kasbank')}
					{:else}
						<div class="sm:col-span-2">{@render staticField('Jenis Transaksi', f.jenis)}</div>
						<div class="sm:col-span-2">{@render staticField(meta.accountLabel, `${f.accountId} — ${f.accountName}`)}</div>
					{/if}
					{@render staticField('Curr ID', f.currId)}
					{#if f.currId !== 'RP'}
						<div class="grid min-w-0 gap-1.5">
							<Label for="gl-rate">Rate Rp. *</Label>
							<MaskedNumberInput id="gl-rate" name="rateRp" bind:value={f.rate} decimals={2} maxIntegerDigits={13} class="text-right" />
						</div>
					{:else}
						<input type="hidden" name="rateRp" value="1" />
						<div></div>
					{/if}
					{#if isPindah}
						{@render picker('Account ID Lawan *', f.lawanId ? `${f.lawanId} — ${f.lawanName}` : '', 'Pilih kas/bank lawan…', 'lawan')}
					{/if}
				{:else if !creating}
					<div class="sm:col-span-2">{@render staticField('No Voucher#', item?.noVoucher ?? '')}</div>
				{/if}
				<div class="grid min-w-0 gap-1.5">
					<Label for="gl-tgl">Tanggal *</Label>
					<DateField id="gl-tgl" name="tgl" bind:value={f.tgl} required />
				</div>
				{#if meta.dir}
					<div class="grid min-w-0 gap-1.5">
						<Label for="gl-nilai">{meta.nilaiLabel} *</Label>
						<MaskedNumberInput id="gl-nilai" name="nilai" bind:value={f.nilai} decimals={2} maxIntegerDigits={13} class="text-right" />
					</div>
					{#if f.currId !== 'RP'}
						<div class="sm:col-span-2">{@render staticField(meta.dir === 'in' ? 'Debet Rp' : 'Kredit Rp', formatNumber(rp), true)}</div>
					{/if}
				{/if}
				<div class="grid min-w-0 gap-1.5 sm:col-span-2">
					<Label for="gl-ket">Keterangan *</Label>
					<Textarea id="gl-ket" name="keterangan" bind:value={f.keterangan} maxlength={250} rows={2} required />
				</div>
				{#if meta.dir && isSettle}
					{#if creating}
						{@render picker(`${meta.party} ID# *`, f.partyId ? `${f.partyId} — ${f.partyName}` : '', `Pilih ${meta.party?.toLowerCase()}…`, 'party')}
					{:else}
						<div class="sm:col-span-2">{@render staticField(`Nama ${meta.party}`, `${f.partyId} — ${f.partyName}`)}</div>
					{/if}
				{/if}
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
	bind:open={kbOpen}
	title={`Daftar ${meta.accountType === 'BANK' ? 'Bank' : 'Kas'}`}
	rows={kasBanks}
	keyField="accountNo"
	selectedKey={f.accountId}
	allowClear={false}
	columns={[
		{ key: 'accountNo', label: 'Account No' },
		{ key: 'accountName', label: 'Account Name' },
		{ key: 'currId', label: 'Curr' }
	]}
	onSelect={(r) => {
		if (!r) return;
		if (r.currId !== f.currId || r.accountNo === f.lawanId) {
			f.lawanId = '';
			f.lawanName = '';
		}
		f.accountId = r.accountNo;
		f.accountName = r.accountName;
		f.currId = r.currId;
		if (r.currId === 'RP') f.rate = 1;
	}}
/>

<LookupPickerDialog
	bind:open={lawanOpen}
	title="Daftar Kas / Bank Lawan"
	rows={lawans}
	keyField="accountNo"
	selectedKey={f.lawanId}
	allowClear={false}
	columns={[
		{ key: 'accountNo', label: 'Account No' },
		{ key: 'accountName', label: 'Account Name' },
		{ key: 'currId', label: 'Curr' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.lawanId = r.accountNo;
		f.lawanName = r.accountName;
	}}
/>

<LookupPickerDialog
	bind:open={partyOpen}
	title={`Daftar ${meta.party}`}
	rows={parties}
	keyField="partyId"
	selectedKey={f.partyId}
	allowClear={false}
	columns={[
		{ key: 'partyId', label: `Kode ${meta.party}#` },
		{ key: 'partyName', label: `Nama ${meta.party}` },
		{ key: 'address', label: 'Alamat' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.partyId = r.partyId;
		f.partyName = r.partyName;
	}}
/>
