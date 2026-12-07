<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { toast } from '$lib/components/ui/sonner';
	import ListFilter from '@lucide/svelte/icons/list-filter';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Printer from '@lucide/svelte/icons/printer';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Search from '@lucide/svelte/icons/search';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { formatNumber } from '$lib/format';
	import {
		FORMULA,
		GL_STATEMENT,
		LINE_TIPE,
		type GlDesignDetail,
		type GlDesignLine,
		type GlFormula,
		type GlLineTipe,
		type GlPilihan,
		type GlStatement,
		type GlStatementRow
	} from '$lib/types/report-gl';
	import type { MemberInfo } from '$lib/types/member';

	/**
	 * Report › GL › Rugi / Laba and Neraca (COT ReportGL4-5, rpt_akuntansi_rugilaba / _neraca): the
	 * REPORT tab (Get Periode, the statement, Print) and the DESIGNER tab (the lines, and the
	 * perkiraan of the picked line).
	 */
	let {
		data
	}: {
		data: {
			kind: GlStatement;
			tab: 'report' | 'designer';
			memberId: number;
			member: MemberInfo | null;
			pilihan: GlPilihan;
			rows: GlStatementRow[];
			lines: GlDesignLine[];
			urutBaru: number;
			line: GlDesignLine | null;
			details: GlDesignDetail[];
		};
	} = $props();

	type Perkiraan = { accountNo: string; accountName: string; tipeAccount: string; currId: string };

	const def = $derived(GL_STATEMENT[data.kind]);
	const base = $derived(`/gl/report/${def.slug}`);
	const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
	const bulan = (ym: string) => `${MONTHS_LONG[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
	const tipeLabel = (t: GlLineTipe) => LINE_TIPE.find((x) => x.value === t)?.label ?? t;
	const shown = $derived(data.rows.filter((r) => r.statusShow));

	function go(params: Record<string, string | null>) {
		const url = new URL(pageState.url);
		for (const [k, v] of Object.entries(params)) {
			if (v === null) url.searchParams.delete(k);
			else url.searchParams.set(k, v);
		}
		return goto(url, { keepFocus: true, noScroll: true });
	}

	const failMessage = (result: { type: string; data?: Record<string, unknown> }) =>
		result.type === 'failure' ? ((result.data?.error as string) ?? 'Terjadi kesalahan.') : 'Terjadi kesalahan.';

	/* --- Get Periode --------------------------------------------------------------------------------- */
	let pilihOpen = $state(false);
	let saving = $state(false);
	let periode = $state('');
	function openPilih() {
		periode = data.pilihan.periode;
		pilihOpen = true;
	}
	let preview = $state<string | null>(null);

	/* --- Designer: a line ------------------------------------------------------------------------------ */
	let lineOpen = $state(false);
	let lf = $state({
		lineId: 0,
		urut: '',
		keterangan: '',
		statusShow: true,
		tipe: 'B' as GlLineTipe,
		formula1: 'B' as GlFormula,
		formula2: 'B' as GlFormula,
		formula3: 'B' as GlFormula
	});
	function openLine(l: GlDesignLine | null) {
		lf = l
			? { lineId: l.lineId, urut: String(l.urut), keterangan: l.keterangan, statusShow: l.statusShow, tipe: l.tipe, formula1: l.formula1, formula2: l.formula2, formula3: l.formula3 }
			: { lineId: 0, urut: String(data.urutBaru), keterangan: '', statusShow: true, tipe: 'B', formula1: 'B', formula2: 'B', formula3: 'B' };
		lineOpen = true;
	}

	/* --- Designer: a line's perkiraan ------------------------------------------------------------------ */
	let detailOpen = $state(false);
	let df = $state({ id: 0, accountNo: '', accountName: '', statusPengali: '1' });
	function openDetail(d: GlDesignDetail | null) {
		df = d ? { id: d.id, accountNo: d.accountNo, accountName: d.accountName, statusPengali: String(d.statusPengali) } : { id: 0, accountNo: '', accountName: '', statusPengali: '1' };
		detailOpen = true;
	}
	let accountOpen = $state(false);
	let accounts = $state<Perkiraan[]>([]);
	let loadingAccount = $state(false);
	async function openAccount() {
		if (accounts.length === 0) {
			loadingAccount = true;
			try {
				const res = await fetch(`${base}/lookup?kind=account`);
				if (!res.ok) throw new Error(String(res.status));
				accounts = await res.json();
			} catch {
				toast.error('Gagal memuat daftar perkiraan.');
				return;
			} finally {
				loadingAccount = false;
			}
		}
		accountOpen = true;
	}

	/* --- Delete ---------------------------------------------------------------------------------------- */
	let confirmOpen = $state(false);
	let busy = $state(false);
	let del = $state<{ action: 'lineDelete' | 'detailDelete'; lineId: number; id: number; text: string }>({ action: 'lineDelete', lineId: 0, id: 0, text: '' });
	let deleteForm = $state<HTMLFormElement>();
	function askLine(l: GlDesignLine) {
		const name = l.keterangan || '(baris kosong)';
		del = {
			action: 'lineDelete',
			lineId: l.lineId,
			id: 0,
			text: `Urut ${l.urut} — ${name}${l.detailCount ? `\nBeserta ${l.detailCount} perkiraan di baris ini.` : ''}\nBerlaku untuk semua member.`
		};
		confirmOpen = true;
	}
	function askDetail(d: GlDesignDetail) {
		del = { action: 'detailDelete', lineId: d.lineId, id: d.id, text: `${d.accountNo} ${d.accountName}\ndari baris "${data.line?.keterangan ?? ''}".` };
		confirmOpen = true;
	}

	const segment = (active: boolean) => ['flex-1 rounded px-2 py-1 text-sm whitespace-nowrap', active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'];
</script>

<svelte:head>
	<title>{def.title} — KELANA ERP System</title>
</svelte:head>

{#snippet segmented(label: string, options: { value: string; label: string }[], value: string, set: (v: string) => void)}
	<div class="grid gap-1.5">
		<Label>{label}</Label>
		<div role="radiogroup" aria-label={label} class="flex gap-1 rounded-md border p-1">
			{#each options as o (o.value)}
				<button type="button" role="radio" aria-checked={value === o.value} class={segment(value === o.value)} onclick={() => set(o.value)}>{o.label}</button>
			{/each}
		</div>
	</div>
{/snippet}

<PageHeader title={def.title}>
	{#snippet actions()}
		{#if data.tab === 'report'}
			<Button variant="outline" onclick={openPilih}><ListFilter /> Get Periode</Button>
			<Button variant="outline" onclick={() => (preview = `${base}/cetak`)}><Printer /> Print Laporan</Button>
		{:else}
			<Button variant="outline" onclick={() => openLine(null)}><Plus /> Tambah Baris</Button>
		{/if}
		<Button variant="outline" onclick={() => invalidateAll()}><RefreshCw /> Refresh</Button>
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4 flex gap-1 border-b">
	{#each [['report', 'Report'], ['designer', 'Designer']] as [t, label] (t)}
		<button
			type="button"
			class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', data.tab === t ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
			onclick={() => go({ tab: t === 'report' ? null : t, line: null })}>{label}</button
		>
	{/each}
</div>

{#if data.tab === 'report'}
	<section class="mt-4 overflow-hidden rounded-md border">
		<div class="flex items-baseline justify-between gap-4 border-b bg-muted/40 px-3 py-2">
			<span class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{def.subTitle}</span>
			<span class="text-sm font-medium">Periode {bulan(data.pilihan.periode)}</span>
		</div>
		<table class="w-full text-sm">
			<tbody>
				{#each shown as r (r.lineId)}
					{#if r.tipe === 'B' && !r.keterangan}
						<tr><td colspan="2" class="h-4"></td></tr>
					{:else}
						<tr class={['border-b last:border-b-0', r.tipe !== 'R' && 'font-semibold', r.tipe.startsWith('T') && 'bg-muted/30']}>
							<td class={['px-3 py-1.5', r.tipe === 'R' && 'pl-8']}>{r.keterangan}</td>
							<td class={['w-48 px-3 py-1.5 text-right tabular-nums', r.nilai < 0 && 'text-destructive']}>{r.nilai === 0 ? '' : formatNumber(r.nilai)}</td>
						</tr>
					{/if}
				{:else}
					<tr><td colspan="2" class="px-3 py-6 text-center text-muted-foreground">Designer masih kosong.</td></tr>
				{/each}
			</tbody>
		</table>
	</section>
	<p class="mt-2 text-xs text-muted-foreground">
		Nilai baris "Ambil Rekapan" = {def.basis} perkiraannya × saldo normal (Debet +1, Kredit −1); baris T1/T2/T3 mencetak totalnya. Susunan baris diatur di tab Designer.
	</p>
{:else}
	<p class="mt-4 text-xs text-muted-foreground">Designer berlaku untuk semua member. Baris dihitung menurut Urut.</p>
	<div class="mt-2 overflow-x-auto rounded-md border">
		<table class="w-full text-sm">
			<thead class="bg-muted/40 text-xs text-muted-foreground">
				<tr>
					<th class="w-16 px-3 py-2 text-right font-medium">Urut</th>
					<th class="px-3 py-2 text-left font-medium">Keterangan</th>
					<th class="w-16 px-3 py-2 text-center font-medium">Print ?</th>
					<th class="w-32 px-3 py-2 text-left font-medium">Tipe ?</th>
					<th class="w-12 px-3 py-2 text-center font-medium">T1</th>
					<th class="w-12 px-3 py-2 text-center font-medium">T2</th>
					<th class="w-12 px-3 py-2 text-center font-medium">T3</th>
					<th class="w-20 px-3 py-2 text-right font-medium">Perkiraan</th>
					<th class="w-20 px-3 py-2"></th>
				</tr>
			</thead>
			<tbody>
				{#each data.lines as l (l.lineId)}
					<tr
						class={['cursor-pointer border-t hover:bg-muted/40', data.line?.lineId === l.lineId && 'bg-primary/10 hover:bg-primary/15']}
						onclick={() => go({ line: String(l.lineId) })}
					>
						<td class="px-3 py-1.5 text-right tabular-nums">{l.urut}</td>
						<td class={['px-3 py-1.5', !l.keterangan && 'text-muted-foreground italic']}>{l.keterangan || '(kosong)'}</td>
						<td class="px-3 py-1.5 text-center"><Checkbox checked={l.statusShow} disabled aria-label="Print ?" /></td>
						<td class="px-3 py-1.5">{tipeLabel(l.tipe)}</td>
						<td class="px-3 py-1.5 text-center font-mono">{l.formula1 === 'B' ? '' : l.formula1}</td>
						<td class="px-3 py-1.5 text-center font-mono">{l.formula2 === 'B' ? '' : l.formula2}</td>
						<td class="px-3 py-1.5 text-center font-mono">{l.formula3 === 'B' ? '' : l.formula3}</td>
						<td class="px-3 py-1.5 text-right tabular-nums">{l.detailCount || ''}</td>
						<td class="px-2 py-1 text-right whitespace-nowrap">
							<Button
								size="icon"
								variant="ghost"
								class="size-7"
								aria-label="Edit baris"
								onclick={(e: MouseEvent) => {
									e.stopPropagation();
									openLine(l);
								}}><Pencil /></Button
							>
							<Button
								size="icon"
								variant="ghost"
								class="size-7 text-destructive"
								aria-label="Hapus baris"
								onclick={(e: MouseEvent) => {
									e.stopPropagation();
									askLine(l);
								}}><Trash2 /></Button
							>
						</td>
					</tr>
				{:else}
					<tr><td colspan="9" class="px-3 py-6 text-center text-muted-foreground">Belum ada baris.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>

	<section class="mt-4 overflow-hidden rounded-md border">
		<div class="flex items-center justify-between gap-4 border-b bg-muted/40 px-3 py-2">
			<span class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
				Detail{#if data.line}&nbsp;— {data.line.keterangan || `Urut ${data.line.urut}`}{/if}
			</span>
			{#if data.line}
				<Button size="sm" variant="outline" onclick={() => openDetail(null)}><Plus /> Tambah Perkiraan</Button>
			{/if}
		</div>
		{#if !data.line}
			<p class="px-3 py-4 text-sm text-muted-foreground">Klik salah satu baris untuk melihat perkiraannya.</p>
		{:else}
			{#if data.line.tipe !== 'R' && data.details.length}
				<p class="border-b px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
					Baris ini bertipe {tipeLabel(data.line.tipe)}: perkiraannya tidak dicetak, tetapi tetap ikut dijumlahkan ke T1/T2/T3 lewat rumusnya (seperti COT).
				</p>
			{/if}
			<table class="w-full text-sm">
				<thead class="bg-muted/20 text-xs text-muted-foreground">
					<tr>
						<th class="w-40 px-3 py-2 text-left font-medium">Account No</th>
						<th class="px-3 py-2 text-left font-medium">Account Name</th>
						<th class="w-36 px-3 py-2 text-left font-medium">Saldo Normal ?</th>
						<th class="w-20 px-3 py-2"></th>
					</tr>
				</thead>
				<tbody>
					{#each data.details as d (d.id)}
						<tr class="border-t">
							<td class="px-3 py-1.5 font-mono">{d.accountNo}</td>
							<td class={['px-3 py-1.5', !d.accountName && 'text-muted-foreground italic']}>{d.accountName || 'bukan perkiraan member ini'}</td>
							<td class="px-3 py-1.5">{d.statusPengali === 1 ? 'Debet' : 'Kredit'}</td>
							<td class="px-2 py-1 text-right whitespace-nowrap">
								<Button size="icon" variant="ghost" class="size-7" aria-label="Edit perkiraan" onclick={() => openDetail(d)}><Pencil /></Button>
								<Button size="icon" variant="ghost" class="size-7 text-destructive" aria-label="Hapus perkiraan" onclick={() => askDetail(d)}><Trash2 /></Button>
							</td>
						</tr>
					{:else}
						<tr><td colspan="4" class="px-3 py-4 text-center text-muted-foreground">Belum ada perkiraan.</td></tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</section>
{/if}

<Dialog.Root bind:open={pilihOpen}>
	<Dialog.Content class="sm:max-w-sm">
		<Dialog.Header>
			<Dialog.Title>Get Periode — {def.title}</Dialog.Title>
			<Dialog.Description>Pilihan disimpan untuk user Anda.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/pilih"
			class="grid gap-4"
			use:enhance={() => {
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						pilihOpen = false;
						await invalidateAll();
					} else toast.error(failMessage(result));
				};
			}}
		>
			<div class="grid gap-1.5">
				<Label for="st-periode">Periode *</Label>
				<Input id="st-periode" name="periode" type="month" bind:value={periode} required />
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (pilihOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Tampilkan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={lineOpen}>
	<Dialog.Content class="sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>{lf.lineId ? 'Edit Baris' : 'Tambah Baris'} — {def.title}</Dialog.Title>
			<Dialog.Description>Designer berlaku untuk semua member.</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/lineSave"
			class="grid gap-4"
			use:enhance={() => {
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						lineOpen = false;
						toast.success('Baris disimpan.');
						const id = result.data?.lineId;
						if (id) await go({ line: String(id) });
						await invalidateAll();
					} else toast.error(failMessage(result));
				};
			}}
		>
			<input type="hidden" name="lineId" value={lf.lineId || ''} />
			<input type="hidden" name="statusShow" value={lf.statusShow ? '1' : '0'} />
			<input type="hidden" name="tipe" value={lf.tipe} />
			<input type="hidden" name="formula1" value={lf.formula1} />
			<input type="hidden" name="formula2" value={lf.formula2} />
			<input type="hidden" name="formula3" value={lf.formula3} />
			<div class="grid grid-cols-[8rem_1fr] gap-4">
				<div class="grid gap-1.5">
					<Label for="ln-urut">Urut *</Label>
					<Input id="ln-urut" name="urut" type="number" min="0" step="1" bind:value={lf.urut} required />
				</div>
				<div class="grid gap-1.5">
					<Label for="ln-ket">Keterangan</Label>
					<Input id="ln-ket" name="keterangan" maxlength={150} bind:value={lf.keterangan} placeholder="Kosongkan untuk baris pemisah" />
				</div>
			</div>
			<label class="flex items-center gap-2 text-sm">
				<Checkbox bind:checked={lf.statusShow} />
				Print ? <span class="text-xs text-muted-foreground">(tampilkan baris ini di laporan)</span>
			</label>
			{@render segmented('Tipe ?', LINE_TIPE, lf.tipe, (v) => (lf.tipe = v as GlLineTipe))}
			<div class="grid gap-3 sm:grid-cols-3">
				{@render segmented('T1', FORMULA, lf.formula1, (v) => (lf.formula1 = v as GlFormula))}
				{@render segmented('T2', FORMULA, lf.formula2, (v) => (lf.formula2 = v as GlFormula))}
				{@render segmented('T3', FORMULA, lf.formula3, (v) => (lf.formula3 = v as GlFormula))}
			</div>
			<p class="text-xs text-muted-foreground">
				Rumus T1/T2/T3: <strong>0</strong> mengosongkan total, <strong>+</strong> / <strong>−</strong> menambah / mengurangi dengan nilai baris ini, Blank tidak
				mengubah.
			</p>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (lineOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={detailOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{df.id ? 'Edit Perkiraan' : 'Tambah Perkiraan'}</Dialog.Title>
			<Dialog.Description>{data.line?.keterangan || `Urut ${data.line?.urut ?? ''}`}</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/detailSave"
			class="grid gap-4"
			use:enhance={({ cancel }) => {
				if (!df.accountNo) {
					toast.error('Account No wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						detailOpen = false;
						toast.success('Perkiraan disimpan.');
						await invalidateAll();
					} else toast.error(failMessage(result));
				};
			}}
		>
			<input type="hidden" name="lineId" value={data.line?.lineId ?? ''} />
			<input type="hidden" name="id" value={df.id || ''} />
			<input type="hidden" name="accountNo" value={df.accountNo} />
			<input type="hidden" name="statusPengali" value={df.statusPengali} />
			<div class="grid min-w-0 gap-1.5">
				<Label>Account No *</Label>
				<Button type="button" variant="outline" class="w-full min-w-0 justify-between" disabled={loadingAccount} onclick={openAccount}>
					<span class="truncate">{df.accountNo ? `${df.accountNo} — ${df.accountName}` : 'Pilih perkiraan…'}</span>
					{#if loadingAccount}<LoaderCircle class="animate-spin" />{:else}<Search class="opacity-60" />{/if}
				</Button>
			</div>
			{@render segmented(
				'Saldo Normal ?',
				[
					{ value: '1', label: 'Debet' },
					{ value: '-1', label: 'Kredit' }
				],
				df.statusPengali,
				(v) => (df.statusPengali = v)
			)}
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (detailOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<LookupPickerDialog
	bind:open={accountOpen}
	title="Daftar Perkiraan"
	rows={accounts}
	keyField="accountNo"
	selectedKey={df.accountNo}
	allowClear={false}
	columns={[
		{ key: 'accountNo', label: 'Kode Perkiraan#' },
		{ key: 'accountName', label: 'Nama Perkiraan' },
		{ key: 'tipeAccount', label: 'Tipe Account' },
		{ key: 'currId', label: 'Curr ID' }
	]}
	onSelect={(r) => {
		if (!r) return;
		df.accountNo = r.accountNo;
		df.accountName = r.accountName;
	}}
/>

<form
	bind:this={deleteForm}
	method="POST"
	action={`?/${del.action}`}
	class="hidden"
	use:enhance={() => {
		busy = true;
		return async ({ result }) => {
			busy = false;
			confirmOpen = false;
			if (result.type === 'success') {
				toast.success('Data dihapus.');
				if (del.action === 'lineDelete' && data.line?.lineId === del.lineId) await go({ line: null });
				await invalidateAll();
			} else toast.error(failMessage(result));
		};
	}}
>
	<input type="hidden" name="lineId" value={del.lineId || ''} />
	<input type="hidden" name="id" value={del.id || ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={del.action === 'lineDelete' ? 'Hapus baris?' : 'Hapus perkiraan?'}
	description={del.text}
	confirmLabel="Hapus"
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => deleteForm?.requestSubmit()}
/>

<PrintPreviewDialog bind:src={preview} title={def.title} />
