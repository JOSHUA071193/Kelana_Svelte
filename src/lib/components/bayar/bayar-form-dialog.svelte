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
	import { BAYAR, tipeOptions, type Bayar, type BayarKasBank, type BayarParty, type BayarSide } from '$lib/types/bayar';

	/**
	 * createForm1 / editForm1 of tAR_Bayar1 / tAP_Bayar1. Tipe Dokumen, Kas/Bank and the party are
	 * fixed once saved (the lines depend on them); Tanggal, Nilai Pembayaran and Keterangan stay editable.
	 */
	let { open = $bindable(false), item, side }: { open?: boolean; item: Bayar | null; side: BayarSide } = $props();

	const meta = $derived(BAYAR[side]);
	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({
		tipeDokumen: '',
		tgl: '',
		kasBank: '',
		kasBankName: '',
		partyId: '',
		partyName: '',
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
		f = {
			tipeDokumen: item?.tipeDokumen ?? meta.tipeDagang,
			tgl: item?.tgl ?? todayIso(),
			kasBank: item?.kasBank ?? '',
			kasBankName: item?.kasBankName ?? '',
			partyId: item?.partyId ?? '',
			partyName: item?.partyName ?? '',
			nilai: item?.nilaiPembayaran ?? 0,
			keterangan: item?.keterangan ?? ''
		};
	});
	const selisih = $derived((f.nilai ?? 0) - ((item?.nilaiDoc ?? 0) + (item?.nilaiLain ?? 0)));

	let kbOpen = $state(false);
	let kasBanks = $state<BayarKasBank[]>([]);
	let partyOpen = $state(false);
	let parties = $state<BayarParty[]>([]);
	let busy = $state<'' | 'kasbank' | 'party'>('');
	async function load<T>(which: 'kasbank' | 'party', have: T[]): Promise<T[] | null> {
		if (have.length > 0) return have;
		busy = which;
		try {
			const res = await fetch(`${meta.path}/lookup?kind=${which}`);
			if (!res.ok) throw new Error(String(res.status));
			return (await res.json()) as T[];
		} catch {
			toast.error(which === 'kasbank' ? 'Gagal memuat daftar kas/bank.' : `Gagal memuat daftar ${meta.party.toLowerCase()}.`);
			return null;
		} finally {
			busy = '';
		}
	}
	async function openKasBank() {
		const rows = await load('kasbank', kasBanks);
		if (rows) {
			kasBanks = rows;
			kbOpen = true;
		}
	}
	async function openParty() {
		const rows = await load('party', parties);
		if (rows) {
			parties = rows;
			partyOpen = true;
		}
	}
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Pembayaran' : `Pembayaran — ${item?.partyName}`}</Dialog.Title>
			<Dialog.Description>Total {meta.docLabel}, Lain-lain dan Selisih dihitung dari detail.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/save"
			use:enterToNext
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				const missing = !creating ? '' : !f.kasBank ? 'Account Kas/Bank wajib dipilih.' : !f.partyId ? `${meta.party} ID# wajib dipilih.` : '';
				if (missing) {
					toast.error(missing);
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success(creating ? 'Pembayaran dibuat. Tambahkan detailnya lewat klik kanan → Detail.' : 'Pembayaran diperbarui.');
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
			<input type="hidden" name="tipeDokumen" value={f.tipeDokumen} />
			<input type="hidden" name="kasBank" value={f.kasBank} />
			<input type="hidden" name="partyId" value={f.partyId} />
			<div class="grid gap-3 sm:grid-cols-2">
				{#if creating}
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label>Tipe Dokumen *</Label>
						<div class="flex gap-1 rounded-md border p-1" role="radiogroup">
							{#each tipeOptions(side) as t (t)}
								<button
									type="button"
									role="radio"
									aria-checked={f.tipeDokumen === t}
									class={['flex-1 rounded px-2 py-1 text-sm', f.tipeDokumen === t ? 'bg-primary text-primary-foreground' : 'hover:bg-muted']}
									onclick={() => (f.tipeDokumen = t)}>{t}</button
								>
							{/each}
						</div>
					</div>
				{:else}
					<div class="sm:col-span-2">{@render staticField('Tipe Dokumen', f.tipeDokumen)}</div>
				{/if}
				<div class="grid min-w-0 gap-1.5">
					<Label for="bayar-tgl">Tanggal *</Label>
					<DateField id="bayar-tgl" name="tgl" bind:value={f.tgl} required />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="bayar-nilai">Nilai Pembayaran Rp. *</Label>
					<MaskedNumberInput id="bayar-nilai" name="nilaiPembayaran" bind:value={f.nilai} decimals={2} maxIntegerDigits={13} class="text-right" />
				</div>
				{#if creating}
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label>Account Kas/Bank *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy !== ''} onclick={openKasBank}>
							<span class="truncate">{f.kasBank ? `${f.kasBank} — ${f.kasBankName}` : 'Pilih kas/bank…'}</span>
							{#if busy === 'kasbank'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label>{meta.party} ID# *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy !== ''} onclick={openParty}>
							<span class="truncate">{f.partyId ? `${f.partyId} — ${f.partyName}` : `Pilih ${meta.party.toLowerCase()}…`}</span>
							{#if busy === 'party'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
				{:else}
					<div class="sm:col-span-2">{@render staticField('Account Kas/Bank', `${f.kasBank} — ${f.kasBankName}`)}</div>
					<div class="sm:col-span-2">{@render staticField(meta.party, `${f.partyId} — ${f.partyName}`)}</div>
					{@render staticField(`Total ${meta.docLabel} Rp.`, formatNumber(item?.nilaiDoc ?? 0), true)}
					{@render staticField('Total Lain-lain Rp.', formatNumber(item?.nilaiLain ?? 0), true)}
					<div class="sm:col-span-2">{@render staticField('Selisih Rp.', formatNumber(selisih), true)}</div>
				{/if}
				<div class="grid min-w-0 gap-1.5 sm:col-span-2">
					<Label for="bayar-ket">Keterangan *</Label>
					<Textarea id="bayar-ket" name="keterangan" bind:value={f.keterangan} maxlength={250} rows={2} required class="uppercase" />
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
	bind:open={kbOpen}
	title="Daftar Kas / Bank"
	rows={kasBanks}
	keyField="accountNo"
	selectedKey={f.kasBank}
	allowClear={false}
	columns={[
		{ key: 'accountNo', label: 'Account No' },
		{ key: 'accountName', label: 'Account Name' },
		{ key: 'currId', label: 'Curr' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.kasBank = r.accountNo;
		f.kasBankName = r.accountName;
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
		{ key: 'partyId', label: `${meta.party} ID#` },
		{ key: 'partyName', label: `Nama ${meta.party}` },
		{ key: 'info', label: side === 'ar' ? 'Alamat' : 'Prinsipal' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.partyId = r.partyId;
		f.partyName = r.partyName;
	}}
/>
