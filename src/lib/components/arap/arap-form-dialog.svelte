<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import DateField from '$lib/components/shared/date-field.svelte';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import { formatNumber } from '$lib/format';
	import { todayIso } from '$lib/field-format';
	import { ARAP_KIND, computeArap, type Arap, type ArapAccount, type ArapKind } from '$lib/types/arap';

	/** createForm1 / editForm1 of the old controller; the account is static once saved. */
	let { open = $bindable(false), item, kind }: { open?: boolean; item: Arap | null; kind: ArapKind } = $props();

	const meta = $derived(ARAP_KIND[kind]);
	const creating = $derived(item === null);
	let saving = $state(false);
	let f = $state({ tanggal: '', noBukti: '', accountNo: '', accountName: '', keterangan: '', dpp: 0 as number | null, ppn: 0 as number | null, noPajak: '-' });
	let seededFor = $state<string | null | undefined>(undefined);
	$effect(() => {
		if (!open) {
			seededFor = undefined;
			return;
		}
		const key = item?.id ?? null;
		if (seededFor === key) return;
		seededFor = key;
		// The old `New` rule: today, DPP / PPN 0, No Pajak '-'. Retur amounts are typed positive.
		f = {
			tanggal: item?.tanggal ?? todayIso(),
			noBukti: item?.noBukti ?? '',
			accountNo: item?.accountNo ?? '',
			accountName: item?.accountName ?? '',
			keterangan: item?.keterangan ?? '',
			dpp: Math.abs(item?.dpp ?? 0),
			ppn: Math.abs(item?.ppn ?? 0),
			noPajak: item?.noPajak || '-'
		};
	});
	const t = $derived(computeArap(f.dpp ?? 0, f.ppn ?? 0, meta.negative));
	const hasPpn = $derived((f.ppn ?? 0) !== 0);

	let pickOpen = $state(false);
	let accounts = $state<ArapAccount[]>([]);
	let loading = $state(false);
	async function openAccounts() {
		loading = true;
		try {
			if (accounts.length === 0) {
				const res = await fetch(`${meta.path}/lookup`);
				if (!res.ok) throw new Error(String(res.status));
				accounts = await res.json();
			}
			pickOpen = true;
		} catch {
			toast.error(`Gagal memuat daftar ${meta.party.toLowerCase()}.`);
		} finally {
			loading = false;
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
			<Dialog.Title>{creating ? `Tambah ${meta.title}` : `${meta.title} — ${item?.noBukti}`}</Dialog.Title>
			<Dialog.Description>
				Tagihan = DPP + PPN, dihitung otomatis.{meta.negative ? ' Isi angka positif; retur disimpan sebagai minus.' : ''}
			</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/save"
			use:enterToNext
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				if (creating && !f.accountNo) {
					toast.error(`Kode ${meta.party}# wajib dipilih.`);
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
			<input type="hidden" name="accountNo" value={f.accountNo} />
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="grid min-w-0 gap-1.5">
					<Label for="arap-tgl">Tanggal *</Label>
					<DateField id="arap-tgl" name="tanggal" bind:value={f.tanggal} required />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="arap-bukti">{meta.noBuktiLabel} *</Label>
					<Input id="arap-bukti" name="noBukti" bind:value={f.noBukti} maxlength={25} required class="uppercase" />
				</div>
				{#if creating}
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label>Kode {meta.party}# *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={loading} onclick={openAccounts}>
							<span class="truncate">{f.accountNo ? `${f.accountNo} — ${f.accountName}` : `Pilih ${meta.party.toLowerCase()}…`}</span>
							{#if loading}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
						</Button>
					</div>
				{:else}
					{@render staticField(`Kode ${meta.party}#`, f.accountNo)}
					{@render staticField(`Nama ${meta.party}`, f.accountName)}
				{/if}
				<div class="grid min-w-0 gap-1.5 sm:col-span-2">
					<Label for="arap-ket">Keterangan *</Label>
					<Input id="arap-ket" name="keterangan" bind:value={f.keterangan} maxlength={250} required class="uppercase" />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="arap-dpp">DPP</Label>
					<MaskedNumberInput id="arap-dpp" name="dpp" bind:value={f.dpp} decimals={2} maxIntegerDigits={13} class="text-right" />
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="arap-ppn">PPN</Label>
					<MaskedNumberInput id="arap-ppn" name="ppn" bind:value={f.ppn} decimals={2} maxIntegerDigits={13} class="text-right" />
				</div>
				{@render staticField('Tagihan', formatNumber(t.tagihan), true)}
				{#if hasPpn}
					<div class="grid min-w-0 gap-1.5">
						<Label for="arap-pajak">No Pajak# *</Label>
						<Input id="arap-pajak" name="noPajak" bind:value={f.noPajak} maxlength={25} required class="uppercase" />
					</div>
				{:else}
					<input type="hidden" name="noPajak" value={f.noPajak} />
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
	bind:open={pickOpen}
	title={`Daftar ${meta.party}`}
	rows={accounts}
	keyField="accountNo"
	selectedKey={f.accountNo}
	allowClear={false}
	columns={[
		{ key: 'accountNo', label: `Kode ${meta.party}#` },
		{ key: 'accountName', label: `Nama ${meta.party}` },
		{ key: 'address', label: 'Alamat' },
		{ key: 'city', label: 'Kota' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.accountNo = r.accountNo;
		f.accountName = r.accountName;
	}}
/>
