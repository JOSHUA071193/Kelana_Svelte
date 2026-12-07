<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import { formatNumber } from '$lib/format';
	import { GL, toRp, type GlAccount, type GlCostAccount, type GlFlags, type GlJurnal, type GlKind, type GlLine, type GlSisa } from '$lib/types/gl-jurnal';

	/**
	 * The *_Detail createForm1 / editForm1: a GL account with its Debet or Kredit. On a Piutang /
	 * Hutang journal a PIUTANG / HUTANG DAGANG line settles one of the party's invoices instead
	 * (Link ID#, Nilai Penyelesaian). CC / CF only when the member has such accounts.
	 */
	let {
		open = $bindable(false),
		kind,
		jurnal,
		line,
		flags
	}: { open?: boolean; kind: GlKind; jurnal: GlJurnal; line: GlLine | null; flags: GlFlags } = $props();

	const meta = $derived(GL[kind]);
	const creating = $derived(line === null);
	let saving = $state(false);
	let f = $state({
		accountId: '',
		accountName: '',
		tipeAccount: '',
		currId: 'RP',
		rate: 1 as number | null,
		debet: 0 as number | null,
		kredit: 0 as number | null,
		keterangan: '',
		docId: '',
		noFaktur: '',
		tagihan: 0,
		bayar: 0 as number | null,
		cc: '',
		ccName: '',
		cf: '',
		cfName: ''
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
		// The old New rule: Keterangan from the header, amounts 0, CC / CF '-', RP at rate 1.
		f = {
			accountId: line?.accountId ?? '',
			accountName: line?.accountName ?? '',
			tipeAccount: line?.tipeAccount ?? '',
			currId: line?.currId ?? 'RP',
			rate: line?.rateRp ?? 1,
			debet: line?.debet ?? 0,
			kredit: line?.kredit ?? 0,
			keterangan: line?.keterangan ?? jurnal.keterangan,
			docId: line?.docId ?? '',
			noFaktur: line?.noFaktur ?? '',
			tagihan: line?.nilaiTagihan ?? 0,
			bayar: line?.nilaiPembayaran ?? 0,
			cc: line?.cc ?? '',
			ccName: line?.ccName ?? '',
			cf: line?.cf ?? '',
			cfName: line?.cfName ?? ''
		};
	});
	const settle = $derived(meta.dir !== null && jurnal.jenisTransaksi === meta.settleJenis && f.tipeAccount === meta.settleAccount);
	/** Pengeluaran takes the invoice's own currency and rate (set on save). */
	const showRate = $derived(kind !== 'memorial' && f.currId !== 'RP' && !(settle && meta.dir === 'out'));

	type Which = 'account' | 'sisa' | 'cc' | 'cf';
	let accOpen = $state(false);
	let sisaOpen = $state(false);
	let ccOpen = $state(false);
	let cfOpen = $state(false);
	let accounts = $state<GlAccount[]>([]);
	let sisa = $state<GlSisa[]>([]);
	let ccs = $state<GlCostAccount[]>([]);
	let cfs = $state<GlCostAccount[]>([]);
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
		if (which === 'account') {
			if (accounts.length === 0) accounts = (await fetchRows<GlAccount>(which, 'account')) ?? [];
			accOpen = true;
		} else if (which === 'sisa') {
			const rows = await fetchRows<GlSisa>(which, `sisa&jurnal=${encodeURIComponent(jurnal.id)}`);
			if (!rows) return;
			sisa = rows;
			if (rows.length === 0) toast.info(`${meta.party} ini tidak punya faktur yang masih terbuka.`);
			else sisaOpen = true;
		} else if (which === 'cc') {
			if (ccs.length === 0) ccs = (await fetchRows<GlCostAccount>(which, 'cc')) ?? [];
			ccOpen = true;
		} else {
			if (cfs.length === 0) cfs = (await fetchRows<GlCostAccount>(which, 'cf')) ?? [];
			cfOpen = true;
		}
	}
	const parseNum = (v: string) => Number(v.replace(/\./g, '').replace(',', '.')) || 0;
</script>

{#snippet staticField(label: string, value: string, right = false)}
	<div class="grid min-w-0 gap-1.5">
		<Label>{label}</Label>
		<div class={['truncate rounded-md border bg-muted px-3 py-2 text-sm', right && 'text-right tabular-nums']} title={value}>{value || '-'}</div>
	</div>
{/snippet}

{#snippet picker(label: string, text: string, placeholder: string, which: Which, span = true)}
	<div class={['grid min-w-0 gap-1.5', span && 'sm:col-span-2']}>
		<Label>{label}</Label>
		<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={busy !== ''} onclick={() => pick(which)}>
			<span class="truncate">{text || placeholder}</span>
			{#if busy === which}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
		</Button>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-xl">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Detail' : `Edit Detail — Line ${line?.lineNo}`}</Dialog.Title>
			<Dialog.Description>{jurnal.noVoucher} · {meta.dir ? jurnal.jenisTransaksi : jurnal.keterangan}</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/lineSave"
			use:enterToNext
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				let missing = '';
				if (!f.accountId) missing = 'Account# wajib dipilih.';
				else if (settle && !f.docId) missing = 'Link ID# (faktur) wajib dipilih.';
				else if (settle && !f.bayar) missing = 'Nilai Penyelesaian tidak boleh nihil, periksa kembali';
				else if (!settle && !f.debet && !f.kredit) missing = 'Debet/Kredit tidak boleh nihil, periksa kembali';
				else if (!settle && f.debet && f.kredit) missing = 'Isi Debet atau Kredit saja, tidak keduanya.';
				if (missing) {
					toast.error(missing);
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
			<input type="hidden" name="id" value={jurnal.id} />
			<input type="hidden" name="lineId" value={line?.id ?? ''} />
			<input type="hidden" name="accountId" value={f.accountId} />
			<input type="hidden" name="docId" value={settle ? f.docId : ''} />
			<input type="hidden" name="cc" value={f.cc} />
			<input type="hidden" name="cf" value={f.cf} />
			{#if !showRate}<input type="hidden" name="rateRp" value={f.rate ?? 1} />{/if}
			<div class="grid gap-3 sm:grid-cols-2">
				{@render picker('Account# *', f.accountId ? `${f.accountId} — ${f.accountName}` : '', 'Pilih perkiraan…', 'account')}
				{#if kind !== 'memorial'}
					{@render staticField('Curr ID', f.currId)}
					{#if showRate}
						<div class="grid min-w-0 gap-1.5">
							<Label for="gll-rate">Rate Rp.</Label>
							<MaskedNumberInput id="gll-rate" name="rateRp" bind:value={f.rate} decimals={2} maxIntegerDigits={13} class="text-right" />
						</div>
					{:else}
						<div></div>
					{/if}
				{/if}
				{#if settle}
					{@render picker('Link ID# *', f.docId ? `${f.docId} — ${f.noFaktur}` : '', 'Pilih faktur…', 'sisa')}
					{@render staticField('No.Faktur', f.noFaktur)}
					{@render staticField('Nilai Tagihan', formatNumber(f.tagihan), true)}
					<div class="grid min-w-0 gap-1.5 sm:col-span-2">
						<Label for="gll-bayar">Nilai Penyelesaian *</Label>
						<MaskedNumberInput id="gll-bayar" name="nilaiPembayaran" bind:value={f.bayar} decimals={2} maxIntegerDigits={13} allowNegative class="text-right" />
						<p class="text-xs text-muted-foreground">
							Positif masuk ke {meta.dir === 'in' ? 'Kredit' : 'Debet'}, minus ke {meta.dir === 'in' ? 'Debet' : 'Kredit'}.
						</p>
					</div>
					<input type="hidden" name="debet" value="0" />
					<input type="hidden" name="kredit" value="0" />
				{:else}
					<div class="grid min-w-0 gap-1.5">
						<Label for="gll-debet">Debet</Label>
						<MaskedNumberInput id="gll-debet" name="debet" bind:value={f.debet} decimals={2} maxIntegerDigits={13} class="text-right" disabled={!!f.kredit} />
						{#if showRate}<p class="text-right text-xs text-muted-foreground tabular-nums">Rp {formatNumber(toRp(f.currId, f.debet ?? 0, f.rate ?? 1))}</p>{/if}
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label for="gll-kredit">Kredit</Label>
						<MaskedNumberInput id="gll-kredit" name="kredit" bind:value={f.kredit} decimals={2} maxIntegerDigits={13} class="text-right" disabled={!!f.debet} />
						{#if showRate}<p class="text-right text-xs text-muted-foreground tabular-nums">Rp {formatNumber(toRp(f.currId, f.kredit ?? 0, f.rate ?? 1))}</p>{/if}
					</div>
					{#if f.debet}<input type="hidden" name="kredit" value="0" />{/if}
					{#if f.kredit}<input type="hidden" name="debet" value="0" />{/if}
					<input type="hidden" name="nilaiPembayaran" value="0" />
				{/if}
				<div class="grid min-w-0 gap-1.5 sm:col-span-2">
					<Label for="gll-ket">Keterangan</Label>
					<Input id="gll-ket" name="keterangan" bind:value={f.keterangan} maxlength={250} />
				</div>
				{#if flags.flagCC}
					{@render picker('Cost Center', f.cc ? `${f.cc} — ${f.ccName}` : '', 'Pilih cost center…', 'cc', false)}
				{/if}
				{#if flags.flagCF}
					{@render picker('Cash Flow', f.cf ? `${f.cf} — ${f.cfName}` : '', 'Pilih cash flow…', 'cf', false)}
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
		f.tipeAccount = r.tipeAccount;
		f.currId = kind === 'memorial' ? 'RP' : r.currId;
		if (f.currId === 'RP') f.rate = 1;
	}}
/>

<LookupPickerDialog
	bind:open={sisaOpen}
	title={`Faktur ${meta.party ?? ''} yang Masih Terbuka`}
	rows={sisa}
	keyField="docId"
	selectedKey={f.docId}
	allowClear={false}
	columns={[
		{ key: 'docId', label: 'Link ID#' },
		{ key: 'noBukti', label: 'No Bukti' },
		{ key: 'tipeDokumen', label: 'Tipe' },
		{ key: 'keterangan', label: 'Keterangan' },
		{ key: 'sisa', label: 'Sisa', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.docId = r.docId;
		f.noFaktur = r.noBukti;
		f.tagihan = parseNum(r.sisa);
	}}
/>

<LookupPickerDialog
	bind:open={ccOpen}
	title="Daftar Cost Center"
	rows={ccs}
	keyField="accountNo"
	selectedKey={f.cc}
	columns={[
		{ key: 'accountNo', label: 'Kode' },
		{ key: 'accountName', label: 'Nama' }
	]}
	onSelect={(r) => {
		f.cc = r?.accountNo ?? '';
		f.ccName = r?.accountName ?? '';
	}}
/>

<LookupPickerDialog
	bind:open={cfOpen}
	title="Daftar Cash Flow"
	rows={cfs}
	keyField="accountNo"
	selectedKey={f.cf}
	columns={[
		{ key: 'accountNo', label: 'Kode' },
		{ key: 'accountName', label: 'Nama' }
	]}
	onSelect={(r) => {
		f.cf = r?.accountNo ?? '';
		f.cfName = r?.accountName ?? '';
	}}
/>
