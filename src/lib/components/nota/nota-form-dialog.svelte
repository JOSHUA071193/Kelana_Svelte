<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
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
	import { NOTA_KIND, computeNota, type Nota, type NotaAccount, type NotaKind, type NotaLookups, type NotaParty } from '$lib/types/nota';

	/** createForm1 / editForm1 of the old controller: GENERAL and OTHERS. */
	let { open = $bindable(false), item, kind, lookups }: { open?: boolean; item: Nota | null; kind: NotaKind; lookups: NotaLookups } = $props();

	const meta = $derived(NOTA_KIND[kind]);
	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({
		tgl: '',
		tglJthTempo: '',
		partyId: '',
		partyName: '',
		orderReff: '',
		buktiReff: '',
		ppn: 0 as number | null,
		currId: 'RP',
		kotor: 0 as number | null,
		potongan: 0 as number | null,
		accountId: '',
		accountName: '',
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
		const today = todayIso();
		// The old `New` rule: today, due today, the member's % PPN, Curr RP. Kredit amounts are typed positive.
		f = {
			tgl: item?.tgl ?? today,
			tglJthTempo: item?.tglJthTempo ?? today,
			partyId: item?.partyId ?? '',
			partyName: item?.partyName ?? '',
			orderReff: item?.orderReff ?? '',
			buktiReff: item?.buktiReff ?? '',
			ppn: item?.ppn ?? lookups.ppn,
			currId: item?.currId ?? 'RP',
			kotor: Math.abs(item?.totalKotor ?? 0),
			potongan: Math.abs(item?.totalPotongan ?? 0),
			accountId: item?.accountId ?? '',
			accountName: item?.accountName ?? '',
			keterangan: item?.keterangan ?? ''
		};
	});
	const t = $derived(computeNota(f.kotor ?? 0, f.potongan ?? 0, f.ppn ?? 0, meta.negative));

	let partyOpen = $state(false);
	let parties = $state<NotaParty[]>([]);
	let accountOpen = $state(false);
	let accounts = $state<NotaAccount[]>([]);
	let busy = $state<'' | 'party' | 'account'>('');
	async function load<T>(which: 'party' | 'account', have: T[]): Promise<T[] | null> {
		if (have.length > 0) return have;
		busy = which;
		try {
			const res = await fetch(`${meta.path}/lookup?kind=${which}`);
			if (!res.ok) throw new Error(String(res.status));
			return (await res.json()) as T[];
		} catch {
			toast.error(which === 'party' ? `Gagal memuat daftar ${meta.party.toLowerCase()}.` : 'Gagal memuat daftar perkiraan.');
			return null;
		} finally {
			busy = '';
		}
	}
	async function openParty() {
		const rows = await load('party', parties);
		if (rows) {
			parties = rows;
			partyOpen = true;
		}
	}
	async function openAccount() {
		const rows = await load('account', accounts);
		if (rows) {
			accounts = rows;
			accountOpen = true;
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
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-3xl">
		<Dialog.Header>
			<Dialog.Title>{creating ? `Tambah ${meta.title}` : `${meta.title} — ${item?.partyName}`}</Dialog.Title>
			<Dialog.Description>
				Total PPN dan Total Netto dihitung otomatis.{meta.negative ? ' Isi angka positif; nota kredit disimpan sebagai minus.' : ''}
			</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/save"
			use:enterToNext
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				const missing = creating && !f.partyId ? `${meta.party} ID# wajib dipilih.` : !f.accountId ? 'Account ID# wajib dipilih.' : '';
				if (missing) {
					toast.error(missing);
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success(creating ? `${meta.title} dibuat.` : `${meta.title} diperbarui.`);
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
			<input type="hidden" name="partyId" value={f.partyId} />
			<input type="hidden" name="currId" value={f.currId} />
			<input type="hidden" name="accountId" value={f.accountId} />

			<h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">General</h3>
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="grid min-w-0 gap-1.5">
					<Label for="nota-tgl">Tanggal *</Label>
					<DateField id="nota-tgl" name="tgl" bind:value={f.tgl} required />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="nota-jt">Tgl Jatuh Tempo *</Label>
					<DateField id="nota-jt" name="tglJthTempo" bind:value={f.tglJthTempo} required />
				</div>
				{#if creating}
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label>{meta.party} ID# *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy !== ''} onclick={openParty}>
							<span class="truncate">{f.partyId ? `${f.partyId} — ${f.partyName}` : `Pilih ${meta.party.toLowerCase()}…`}</span>
							{#if busy === 'party'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
				{:else}
					{@render staticField(`${meta.party} ID#`, f.partyId)}
					{@render staticField(`Nama ${meta.party}`, f.partyName)}
				{/if}
				<div class="grid min-w-0 gap-1.5">
					<Label for="nota-order">Order Reff# *</Label>
					<Input id="nota-order" name="orderReff" bind:value={f.orderReff} maxlength={25} required class="uppercase" />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="nota-bukti">Bukti Reff# *</Label>
					<Input id="nota-bukti" name="buktiReff" bind:value={f.buktiReff} maxlength={25} required class="uppercase" />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="nota-ppn">% PPN *</Label>
					<MaskedNumberInput id="nota-ppn" name="ppn" bind:value={f.ppn} decimals={2} maxIntegerDigits={3} class="text-right" />
				</div>
			</div>

			<h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Others</h3>
			<div class="grid gap-3 sm:grid-cols-2">
				{#if creating}
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label>Curr. ID# *</Label>
						<div class="flex flex-wrap gap-1 rounded-md border p-1" role="radiogroup">
							{#each lookups.currencies as c (c)}
								<button
									type="button"
									role="radio"
									aria-checked={f.currId === c}
									class={['flex-1 rounded px-2 py-1 text-sm whitespace-nowrap', f.currId === c ? 'bg-primary text-primary-foreground' : 'hover:bg-muted']}
									onclick={() => (f.currId = c)}>{c}</button
								>
							{/each}
						</div>
					</div>
				{:else}
					<div class="sm:col-span-2">{@render staticField('Curr. ID#', f.currId)}</div>
				{/if}
				<div class="grid min-w-0 gap-1.5">
					<Label for="nota-kotor">Total Kotor</Label>
					<MaskedNumberInput id="nota-kotor" name="totalKotor" bind:value={f.kotor} decimals={2} maxIntegerDigits={13} class="text-right" />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="nota-pot">Total Potongan</Label>
					<MaskedNumberInput id="nota-pot" name="totalPotongan" bind:value={f.potongan} decimals={2} maxIntegerDigits={13} class="text-right" />
				</div>
				{@render staticField('Total PPN', formatNumber(t.totalPPN), true)}
				{@render staticField('Total Netto', formatNumber(t.totalNetto), true)}
				<div class="grid min-w-0 gap-1.5 sm:col-span-2">
					<Label>Account ID# *</Label>
					<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy !== ''} onclick={openAccount}>
						<span class="truncate">{f.accountId ? `${f.accountId} — ${f.accountName}` : 'Pilih perkiraan…'}</span>
						{#if busy === 'account'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
					</Button>
				</div>
				<div class="grid min-w-0 gap-1.5 sm:col-span-2">
					<Label for="nota-ket">Keterangan *</Label>
					<Textarea id="nota-ket" name="keterangan" bind:value={f.keterangan} maxlength={100} rows={2} required class="uppercase" />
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
	bind:open={partyOpen}
	title={`Daftar ${meta.party}`}
	rows={parties}
	keyField="partyId"
	selectedKey={f.partyId}
	allowClear={false}
	columns={[
		{ key: 'partyId', label: `${meta.party} ID#` },
		{ key: 'partyName', label: `Nama ${meta.party}` },
		{ key: 'info', label: meta.side === 'AR' ? 'Tipe Harga' : 'Prinsipal' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.partyId = r.partyId;
		f.partyName = r.partyName;
	}}
/>

<LookupPickerDialog
	bind:open={accountOpen}
	title="Daftar Perkiraan"
	rows={accounts}
	keyField="accountNo"
	selectedKey={f.accountId}
	allowClear={false}
	columns={[
		{ key: 'accountNo', label: 'Account No' },
		{ key: 'accountName', label: 'Account Name' },
		{ key: 'tipeAccount', label: 'Tipe' },
		{ key: 'currId', label: 'Curr' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.accountId = r.accountNo;
		f.accountName = r.accountName;
	}}
/>
