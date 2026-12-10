<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';

	/**
	 * Closing Stok Barang (COT Inventory27 → tClosingStok0 form1 "Closing Stok - Bulanan"): Cabang,
	 * the user's Periode, and "Closing Stok", which asks for the month (dialog_periode) and runs
	 * sp_generate_SaldoAwal_Stok up to it.
	 */
	let { data } = $props();

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	/** MMM-yyyy, as the old grid showed Periode. */
	const bulan = (v: string) => (v ? `${MONTHS[Number(v.slice(5, 7)) - 1]}-${v.slice(0, 4)}` : '-');
	const now = new Date();
	const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
	const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
	const lastMonth = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;

	let open = $state(false);
	let busy = $state(false);
	let periode = $state('');
	function openDialog() {
		// dialog_periode's New rule: the user's Periode, else today.
		periode = data.info.periode || thisMonth;
		open = true;
	}
</script>

<svelte:head>
	<title>Closing Stok Barang — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Closing Stok Barang">
	{#snippet actions()}
		<Button onclick={openDialog} disabled={data.memberId === 0}><CalendarRange /> Closing Stok</Button>
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<section class="mt-4 overflow-hidden rounded-md border">
	<div class="border-b bg-muted/40 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Closing Stok - Bulanan</div>
	<dl class="grid gap-x-6 gap-y-2 px-3 py-3 text-sm sm:grid-cols-3">
		<div><dt class="text-xs text-muted-foreground">Periode</dt><dd class="font-medium">{bulan(data.info.periode)}</dd></div>
		<div><dt class="text-xs text-muted-foreground">Saldo Awal Pertama</dt><dd class="font-medium">{bulan(data.info.saldoAwalPertama)}</dd></div>
		<div><dt class="text-xs text-muted-foreground">Saldo Awal Terbentuk s/d</dt><dd class="font-medium">{bulan(data.info.saldoAwalTerakhir)}</dd></div>
	</dl>
</section>

<p class="mt-2 text-xs text-muted-foreground">
	Closing menghitung ulang saldo awal stok setiap gudang, bulan demi bulan, dari saldo awal pertama sampai bulan yang dipilih (saldo awal bulan berikutnya = saldo awal +
	masuk − keluar). Bulan berjalan tidak boleh di-closing.
</p>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Closing Stok</Dialog.Title>
			<Dialog.Description>Closing stok barang sampai dengan bulan yang dipilih.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/closing"
			class="grid gap-4"
			use:enhance={({ cancel }) => {
				if (!periode) {
					toast.error('Periode wajib diisi.');
					cancel();
					return;
				}
				if (periode >= thisMonth) {
					toast.error('Tidak boleh closing, bulan belum berakhir.');
					cancel();
					return;
				}
				busy = true;
				return async ({ result }) => {
					busy = false;
					if (result.type === 'success') {
						open = false;
						toast.success((result.data?.pesan as string) ?? 'Sukses Closing Stok Barang.');
						await invalidateAll();
					} else {
						toast.error(result.type === 'failure' ? ((result.data?.error as string) ?? 'Terjadi kesalahan.') : 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<div class="grid gap-1.5">
				<Label for="cs-periode">Periode *</Label>
				<Input id="cs-periode" name="periode" type="month" bind:value={periode} max={lastMonth} required readonly={busy} />
			</div>
			{#if busy}
				<p class="text-sm text-muted-foreground">Sedang memproses closing, ini bisa memakan waktu beberapa menit…</p>
			{/if}
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={busy}>Batal</Button>
				<Button type="submit" disabled={busy}>
					{#if busy}<LoaderCircle class="animate-spin" />{/if}
					Proses Closing
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
