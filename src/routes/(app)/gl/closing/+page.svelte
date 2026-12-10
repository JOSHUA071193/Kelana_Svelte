<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import LookupSearch from '$lib/components/shared/lookup-search.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Settings from '@lucide/svelte/icons/settings';
	import LockKeyhole from '@lucide/svelte/icons/lock-keyhole';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import { exportLoader } from '$lib/table-filter';
	import { RL_LABEL, type GlClosingRl, type GlClosingSetting } from '$lib/types/gl-closing';
	import type { GlReportRow } from '$lib/types/report-gl';

	let { data } = $props();

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const bulan = (ym: string) => (ym ? `${MONTHS[Number(ym.slice(5, 7)) - 1]}-${ym.slice(0, 4)}` : '—');

	const setting = $derived(data.closing?.setting ?? null);
	const RL: GlClosingRl[] = ['rl1', 'rl2', 'rl3'];
	const rlInvalid = $derived(!!data.closing && RL.some((k) => !data.closing!.rlName[k]));

	const money = (key: string, label: string): DataTableColumn => ({ key, label, sortable: true, type: 'number', align: 'right', aggregate: 'sum' });
	/** Proses_ClosingGL2 grid1 (TRIAL BALANCE - CLOSING G/L). */
	const columns: DataTableColumn[] = [
		{ key: 'accountNo', label: 'Kode Perkiraan', sortable: true, filter: 'text', hideable: false },
		{ key: 'accountName', label: 'Nama Perkiraan', sortable: true, filter: 'text' },
		{ key: 'tipeAccount', label: 'Tipe Account', sortable: true, filter: 'text' },
		money('saldoAwal', 'Saldo Awal'),
		money('mutasiDebet', 'Mutasi Debet'),
		money('mutasiKredit', 'Mutasi Kredit'),
		money('saldoAkhir', 'Saldo Akhir')
	];
	const loadExportRows = exportLoader<GlReportRow>('/gl/closing/export', () => pageState.url.search);
	const amount = (v: unknown) => formatNumber(Number(v ?? 0));

	type Result = { type: string; data?: Record<string, unknown> };
	let busy = $state(false);

	/* --- CLOSING G/L ("Yakin data ini mau diproses ?") ---------------------------------------- */
	let confirmOpen = $state(false);
	let prosesForm = $state<HTMLFormElement>();
	const afterProses = () => {
		busy = true;
		return async ({ result }: { result: Result }) => {
			busy = false;
			confirmOpen = false;
			if (result.type === 'success') toast.success(String(result.data?.message ?? 'Berhasil.'));
			else if (result.type === 'failure') toast.error(String(result.data?.error ?? 'Terjadi kesalahan.'), { duration: 8000 });
			await invalidateAll();
		};
	};

	/* --- Setting ------------------------------------------------------------------------------- */
	let settingOpen = $state(false);
	let form = $state<GlClosingSetting>({ periode: '', bs1: '', bs2: '', is1: '', is2: '', rl1: '', rl2: '', rl3: '' });
	let rlDisplay = $state<Record<GlClosingRl, string>>({ rl1: '', rl2: '', rl3: '' });
	const accountOptions = $derived(data.accounts.map((a) => ({ label: `${a.accountNo} — ${a.accountName}`, accountNo: a.accountNo })));
	function openSetting() {
		const s = setting ?? { periode: '', bs1: '', bs2: '', is1: '', is2: '', rl1: '', rl2: '', rl3: '' };
		form = { ...s };
		for (const k of RL) {
			const a = data.accounts.find((x) => x.accountNo === s[k]);
			// A code that is no active detail perkiraan is not kept: it has to be chosen again.
			if (!a) form[k] = '';
			rlDisplay[k] = a ? `${a.accountNo} — ${a.accountName}` : '';
		}
		settingOpen = true;
	}
	const afterSetting = () => {
		busy = true;
		return async ({ result }: { result: Result }) => {
			busy = false;
			if (result.type === 'success') {
				settingOpen = false;
				toast.success(String(result.data?.message ?? 'Berhasil.'));
				await invalidateAll();
			} else if (result.type === 'failure') toast.error(String(result.data?.error ?? 'Terjadi kesalahan.'));
		};
	};
</script>

<svelte:head>
	<title>Closing G/L — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Closing G/L">
	{#snippet actions()}
		<Button variant="outline" onclick={openSetting} disabled={!data.closing}><Settings /> Setting</Button>
		<Button onclick={() => (confirmOpen = true)} disabled={!setting?.periode || busy}><LockKeyhole /> Closing G/L</Button>
		<Button variant="outline" onclick={() => invalidateAll()}><RefreshCw /> Refresh</Button>
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

{#if data.closing && setting}
	<section class="mt-4 grid gap-3 rounded-md border p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
		<div>
			<div class="text-xs text-muted-foreground uppercase">Periode Terakhir</div>
			<div class="text-lg font-semibold">{bulan(setting.periode)}</div>
			<div class="text-xs text-muted-foreground">bulan yang di-closing berikutnya</div>
		</div>
		<div>
			<div class="text-xs text-muted-foreground uppercase">Akun Neraca (BS)</div>
			<div class="font-medium">{setting.bs1 || '—'} s/d {setting.bs2 || '—'}</div>
			<div class="mt-2 text-xs text-muted-foreground uppercase">Akun Rugi/Laba (IS)</div>
			<div class="font-medium">{setting.is1 || '—'} s/d {setting.is2 || '—'}</div>
		</div>
		<div class="sm:col-span-2">
			{#each RL as k (k)}
				<div class="flex gap-2">
					<span class="w-48 shrink-0 text-muted-foreground">{RL_LABEL[k]}</span>
					<span class="font-medium">{setting[k] || '—'}</span>
					{#if data.closing.rlName[k]}
						<span class="truncate">{data.closing.rlName[k]}</span>
					{:else}
						<span class="text-destructive">tidak ada di perkiraan detail aktif</span>
					{/if}
				</div>
			{/each}
		</div>
	</section>
	{#if rlInvalid}
		<div class="mt-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm">
			Akun RL belum benar, jadi closing akan ditolak. Perbaiki lewat <button type="button" class="underline" onclick={openSetting}>Setting</button>.
		</div>
	{/if}
{/if}

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Detail Trial Balance <span class="font-normal text-muted-foreground normal-case">— periode {bulan(setting?.periode ?? '')}</span>
	</h2>
	{#if data.trial}
		<DataTable
			pageSizes={[15, 30, 50, 100]}
			{columns}
			rows={data.trial.rows}
			page={data.trial.page}
			pageSize={data.trial.pageSize}
			total={data.trial.total}
			totalPages={data.trial.totalPages}
			totals={data.trial.totals}
			{loadExportRows}
			searchPlaceholder="Cari kode / nama perkiraan..."
		>
			{#snippet row(item: GlReportRow)}
				<TableRow class={item.header ? 'bg-muted/30 font-semibold' : undefined}>
					<TableCell class="whitespace-nowrap">{item.accountNo}</TableCell>
					<TableCell class="max-w-[360px] truncate" title={String(item.accountName)}>{item.accountName}</TableCell>
					<TableCell>{item.tipeAccount}</TableCell>
					<TableCell class="text-right tabular-nums">{amount(item.saldoAwal)}</TableCell>
					<TableCell class="text-right tabular-nums">{amount(item.mutasiDebet)}</TableCell>
					<TableCell class="text-right tabular-nums">{amount(item.mutasiKredit)}</TableCell>
					<TableCell class="text-right tabular-nums">{amount(item.saldoAkhir)}</TableCell>
				</TableRow>
			{/snippet}
		</DataTable>
	{:else}
		<p class="rounded-md border px-4 py-6 text-center text-sm text-muted-foreground">Periode Terakhir belum diisi. Isi lewat Setting.</p>
	{/if}
	<p class="mt-2 text-xs text-muted-foreground">
		Closing G/L menutup bulan Periode Terakhir: mutasi debet dan kredit harus balance, rugi/laba bulan itu dijurnal ke RL2/RL3, dan pada Desember saldo neraca dibawa ke
		saldo awal tahun berikutnya. Setelah itu Periode Terakhir maju satu bulan.
	</p>
</div>

<Dialog.Root bind:open={settingOpen}>
	<Dialog.Content class="sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>Setting Closing G/L</Dialog.Title>
			<Dialog.Description>Mengubah Periode Terakhir ke bulan yang sudah di-closing membuat bulan itu bisa di-closing lagi; pastikan sesuai.</Dialog.Description>
		</Dialog.Header>
		<form method="POST" action="?/setting" class="grid gap-4" use:enhance={afterSetting}>
			<div class="grid grid-cols-[9rem_1fr] items-center gap-x-3 gap-y-3">
				<Label for="cl-periode">Periode Terakhir *</Label>
				<Input id="cl-periode" name="periode" type="month" bind:value={form.periode} required />
				<Label for="cl-bs1">Akun Neraca (BS) *</Label>
				<div class="flex items-center gap-2">
					<Input id="cl-bs1" name="bs1" maxlength={25} bind:value={form.bs1} required />
					<span class="text-sm text-muted-foreground">s/d</span>
					<Input name="bs2" maxlength={25} bind:value={form.bs2} aria-label="Akun Neraca sampai" required />
				</div>
				<Label for="cl-is1">Akun Rugi/Laba (IS) *</Label>
				<div class="flex items-center gap-2">
					<Input id="cl-is1" name="is1" maxlength={25} bind:value={form.is1} required />
					<span class="text-sm text-muted-foreground">s/d</span>
					<Input name="is2" maxlength={25} bind:value={form.is2} aria-label="Akun Rugi/Laba sampai" required />
				</div>
				{#each RL as k (k)}
					<Label for={`cl-${k}`}>{RL_LABEL[k]} *</Label>
					<div>
						<input type="hidden" name={k} value={form[k]} />
						<LookupSearch
							id={`cl-${k}`}
							options={accountOptions}
							bind:display={rlDisplay[k]}
							placeholder="Pilih perkiraan..."
							onSelect={(item) => (form[k] = String(item.accountNo))}
							onClear={() => (form[k] = '')}
						/>
					</div>
				{/each}
			</div>
			<p class="text-xs text-muted-foreground">Rentang akun dibandingkan sebagai teks, seperti di program lama: 4 s/d 9 mencakup 4104 tetapi tidak 9999.</p>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (settingOpen = false)} disabled={busy}>Batal</Button>
				<Button type="submit" disabled={busy || RL.some((k) => !form[k])}>
					{#if busy}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<form method="POST" action="?/proses" class="hidden" bind:this={prosesForm} use:enhance={afterProses}></form>

<ConfirmDialog
	bind:open={confirmOpen}
	title="Yakin data ini mau diproses ?"
	description={`Closing G/L periode ${bulan(setting?.periode ?? '')}.`}
	confirmLabel="Closing G/L"
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => prosesForm?.requestSubmit()}
/>
