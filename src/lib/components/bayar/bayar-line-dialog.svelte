<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import { formatNumber } from '$lib/format';
	import { BAYAR, lineRp, type Bayar, type BayarAccount, type BayarInvoice, type BayarLine, type BayarSide } from '$lib/types/bayar';

	/**
	 * tAR_Bayar2 / tAP_Bayar2 createForm1 / editForm1: a PIUTANG / HUTANG line settles one of the
	 * party's invoices; an ACCOUNT line books an amount (negative for a debit) to a GL account.
	 */
	let { open = $bindable(false), side, bayar, line }: { open?: boolean; side: BayarSide; bayar: Bayar; line: BayarLine | null } = $props();

	const meta = $derived(BAYAR[side]);
	const creating = $derived(line === null);
	let saving = $state(false);
	let f = $state({
		jenis: '',
		docId: '',
		buktiId: '',
		currId: 'RP',
		nilaiAsli: 0,
		nilai: 0 as number | null,
		rate: 1 as number | null,
		accountId: '',
		accountName: '',
		lain: 0 as number | null
	});
	let seededFor = $state<string | null | undefined>(undefined);
	$effect(() => {
		if (!open) {
			seededFor = undefined;
			return;
		}
		const key = line?.id ?? null;
		if (seededFor === key) return;
		seededFor = key;
		// The old New rule: Jenis PIUTANG / HUTANG, Curr RP, rate 1, amounts 0.
		f = {
			jenis: line?.jenisDokumen ?? meta.jenisDoc,
			docId: line?.docId ?? '',
			buktiId: line?.buktiId ?? '',
			currId: line?.currId || 'RP',
			nilaiAsli: line?.nilaiAsli ?? 0,
			nilai: line?.nilaiPembayaran ?? 0,
			rate: line?.currRate ?? 1,
			accountId: line?.accountId === '-' ? '' : (line?.accountId ?? ''),
			accountName: line?.accountName ?? '',
			lain: line?.nilaiLainRp ?? 0
		};
	});
	const isDoc = $derived(f.jenis === meta.jenisDoc);
	const rp = $derived(lineRp(f.currId, f.nilai ?? 0, f.rate ?? 1));

	let invOpen = $state(false);
	let invoices = $state<BayarInvoice[]>([]);
	let accOpen = $state(false);
	let accounts = $state<BayarAccount[]>([]);
	let busy = $state<'' | 'invoice' | 'account'>('');
	async function openInvoices() {
		busy = 'invoice';
		try {
			const res = await fetch(`${meta.path}/lookup?kind=invoice&bayar=${encodeURIComponent(bayar.id)}`);
			if (!res.ok) throw new Error(String(res.status));
			invoices = ((await res.json()) as BayarInvoice[]).map((r) => ({ ...r, tgl: r.tgl.split('-').reverse().join('-') }));
			if (invoices.length === 0) toast.info(`${meta.party} ini tidak punya faktur yang bisa dibayar.`);
			else invOpen = true;
		} catch {
			toast.error('Gagal memuat daftar faktur.');
		} finally {
			busy = '';
		}
	}
	async function openAccounts() {
		busy = 'account';
		try {
			if (accounts.length === 0) {
				const res = await fetch(`${meta.path}/lookup?kind=account`);
				if (!res.ok) throw new Error(String(res.status));
				accounts = await res.json();
			}
			accOpen = true;
		} catch {
			toast.error('Gagal memuat daftar perkiraan.');
		} finally {
			busy = '';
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
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-xl">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Detail' : 'Edit Detail'}</Dialog.Title>
			<Dialog.Description>{bayar.tipeDokumen} · {bayar.partyName}</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/lineSave"
			use:enterToNext
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				const missing = !creating ? '' : isDoc && !f.docId ? 'Faktur wajib dipilih.' : !isDoc && !f.accountId ? 'Account ID# wajib dipilih.' : '';
				if (missing) {
					toast.error(missing);
					cancel();
					return;
				}
				if (isDoc && f.currId !== 'RP' && (f.rate ?? 1) === 1) {
					toast.error('Rate Currency belum dimasukkan,periksa kembali');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success(creating ? 'Detail ditambahkan.' : 'Detail diperbarui.');
						open = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={bayar.id} />
			<input type="hidden" name="lineId" value={line?.id ?? ''} />
			<input type="hidden" name="jenis" value={f.jenis} />
			<input type="hidden" name="docId" value={f.docId} />
			<input type="hidden" name="accountId" value={f.accountId} />
			<div class="grid gap-3 sm:grid-cols-2">
				{#if creating}
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label>Jenis Dokumen *</Label>
						<div class="flex gap-1 rounded-md border p-1" role="radiogroup">
							{#each [meta.jenisDoc, 'ACCOUNT'] as j (j)}
								<button
									type="button"
									role="radio"
									aria-checked={f.jenis === j}
									class={['flex-1 rounded px-2 py-1 text-sm', f.jenis === j ? 'bg-primary text-primary-foreground' : 'hover:bg-muted']}
									onclick={() => (f.jenis = j)}>{j}</button
								>
							{/each}
						</div>
					</div>
				{:else}
					<div class="sm:col-span-2">{@render staticField('Jenis Dokumen', f.jenis)}</div>
				{/if}

				{#if isDoc}
					{#if creating}
						<div class="grid min-w-0 gap-1.5 sm:col-span-2">
							<Label>Faktur ID# *</Label>
							<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy !== ''} onclick={openInvoices}>
								<span class="truncate">{f.docId ? f.buktiId : 'Pilih faktur…'}</span>
								{#if busy === 'invoice'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
							</Button>
						</div>
					{:else}
						<div class="sm:col-span-2">{@render staticField('Faktur ID#', f.buktiId)}</div>
					{/if}
					{@render staticField('Curr#', f.currId)}
					{@render staticField('Nilai Original', formatNumber(f.nilaiAsli), true)}
					<div class="grid min-w-0 gap-1.5">
						<Label for="bl-nilai">Nilai Pembayaran{f.currId !== 'RP' ? ` (${f.currId})` : ''}</Label>
						<MaskedNumberInput id="bl-nilai" name="nilaiPembayaran" bind:value={f.nilai} decimals={2} maxIntegerDigits={13} class="text-right" />
					</div>
					{#if f.currId !== 'RP'}
						<div class="grid min-w-0 gap-1.5">
							<Label for="bl-rate">Curr.Rate Rp. *</Label>
							<MaskedNumberInput id="bl-rate" name="currRate" bind:value={f.rate} decimals={2} maxIntegerDigits={13} class="text-right" />
						</div>
					{:else}
						<input type="hidden" name="currRate" value="1" />
					{/if}
					<div class="sm:col-span-2">{@render staticField('Total Nilai Pembayaran Rp.', formatNumber(rp), true)}</div>
				{:else}
					{#if creating}
						<div class="grid min-w-0 gap-1.5 sm:col-span-2">
							<Label>Account ID# *</Label>
							<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy !== ''} onclick={openAccounts}>
								<span class="truncate">{f.accountId ? `${f.accountId} — ${f.accountName}` : 'Pilih perkiraan…'}</span>
								{#if busy === 'account'}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
							</Button>
						</div>
					{:else}
						<div class="sm:col-span-2">{@render staticField('Account', `${f.accountId} — ${f.accountName}`)}</div>
					{/if}
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label for="bl-lain">Total Nilai Lain-Lain Rp.</Label>
						<MaskedNumberInput id="bl-lain" name="nilaiLain" bind:value={f.lain} decimals={2} maxIntegerDigits={13} allowNegative class="text-right" />
						<p class="text-xs text-muted-foreground">Isi minus untuk posisi kebalikannya di jurnal.</p>
					</div>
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
	bind:open={invOpen}
	title={`Daftar Faktur ${meta.party}`}
	rows={invoices}
	keyField="docId"
	selectedKey={f.docId}
	allowClear={false}
	columns={[
		{ key: 'buktiId', label: 'Faktur ID#' },
		{ key: 'tgl', label: 'Tanggal' },
		{ key: 'orderReff', label: 'Order Reff#' },
		{ key: 'buktiReff', label: 'Bukti Reff#' },
		{ key: 'currId', label: 'Curr' },
		{ key: 'totalNetto', label: 'Total Nilai', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.docId = r.docId;
		f.buktiId = r.buktiId;
		f.currId = r.currId;
		f.nilaiAsli = Number(r.totalNetto.replace(/\./g, '').replace(',', '.')) || 0;
		if (r.currId === 'RP') f.rate = 1;
	}}
/>

<LookupPickerDialog
	bind:open={accOpen}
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
