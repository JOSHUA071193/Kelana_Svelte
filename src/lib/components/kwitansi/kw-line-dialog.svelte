<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import { formatNumber } from '$lib/format';
	import type { KwLine, KwPiutang } from '$lib/types/kwitansi';

	/** One invoice of a Tagihan receipt (tKwitansi2 createForm1 / editForm1): the invoice and the amount paid. */
	let { open = $bindable(false), kwId, line }: { open?: boolean; kwId: string; line: KwLine | null } = $props();

	const creating = $derived(line === null);
	let saving = $state(false);
	let invoice = $state<KwPiutang | null>(null);
	let rows = $state<KwPiutang[]>([]);
	let loading = $state(false);
	let pickerOpen = $state(false);
	let amount = $state<number | null>(null);

	const tgl = (iso: string) => (iso ? iso.split('-').reverse().join('-') : '');

	$effect(() => {
		if (!open) return;
		invoice = null;
		amount = line?.totalNetto ?? null;
		if (!line) load();
	});

	async function load() {
		loading = true;
		try {
			const res = await fetch(`/sales/kwitansi/lookup?kind=tagihan&kw=${encodeURIComponent(kwId)}`);
			if (!res.ok) throw new Error(String(res.status));
			rows = ((await res.json()) as KwPiutang[]).map((r) => ({ ...r, tgl: tgl(r.tgl) }));
		} catch {
			toast.error('Gagal memuat daftar invoice.');
			rows = [];
		} finally {
			loading = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="grid-cols-1 sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>{creating ? 'Tambah Invoice' : `Edit Invoice ${line?.buktiId}`}</Dialog.Title>
			<Dialog.Description>Invoice customer ini yang belum masuk kwitansi mana pun.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/lineSave"
			class="grid min-w-0 gap-4"
			use:enhance={({ cancel }) => {
				if (creating && !invoice) {
					toast.error('Invoice wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success(creating ? 'Invoice ditambahkan.' : 'Invoice diperbarui.');
						open = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="kwId" value={kwId} />
			<input type="hidden" name="lineId" value={line?.id ?? ''} />
			<input type="hidden" name="arId" value={invoice?.arId ?? ''} />
			<div class="grid min-w-0 gap-1.5">
				<Label>No. Invoice *</Label>
				{#if creating}
					<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={loading} onclick={() => (pickerOpen = true)}>
						<span class="truncate">{invoice ? `${invoice.buktiId} — ${invoice.tgl}` : loading ? 'Memuat invoice…' : 'Pilih invoice…'}</span>
						<Search class="opacity-60" />
					</Button>
				{:else}
					<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm">{line?.buktiId}</div>
				{/if}
			</div>
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="grid min-w-0 gap-1.5">
					<Label>Tgl Invoice</Label>
					<div class="rounded-md border bg-muted px-3 py-2 text-sm">{(creating ? invoice?.tgl : tgl(line?.tgl ?? '')) || '-'}</div>
				</div>
				<div class="grid min-w-0 gap-1.5">
					<Label for="kwl-total">Total Netto *</Label>
					<MaskedNumberInput id="kwl-total" name="totalNetto" bind:value={amount} decimals={2} maxIntegerDigits={13} class="text-right" />
				</div>
			</div>
			{#if creating && invoice}
				<p class="text-xs text-muted-foreground">Netto invoice {formatNumber(Number(invoice.nilai))}. Isi lebih kecil bila dibayar sebagian.</p>
			{/if}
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
	title="Pilih Invoice"
	{rows}
	keyField="arId"
	selectedKey={invoice?.arId ?? ''}
	allowClear={false}
	columns={[
		{ key: 'buktiId', label: 'Bukti#' },
		{ key: 'tgl', label: 'Tgl Invoice' },
		{ key: 'buktiReff', label: 'Surat Jalan' },
		{ key: 'orderReff', label: 'Sales Order' },
		{ key: 'total', label: 'Total Netto', class: 'text-right tabular-nums' }
	]}
	onSelect={(r) => {
		if (!r) return;
		invoice = r;
		amount = Number(r.nilai);
	}}
/>
