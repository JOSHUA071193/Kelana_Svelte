<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import DateField from '$lib/components/shared/date-field.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Printer from '@lucide/svelte/icons/printer';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Check from '@lucide/svelte/icons/check';
	import ImageOff from '@lucide/svelte/icons/image-off';
	import FileText from '@lucide/svelte/icons/file-text';
	import Eye from '@lucide/svelte/icons/eye';
	import { formatNumber } from '$lib/format';
	import { tglMobile, type AktivitasTipe, type MobileAktivitas, type MobileTanggal } from '$lib/types/mobile-aktivitas';

	let { data } = $props();

	const base = '/mobile/report/aktivitas';
	const fileUrl = (id: string) => `${base}/file/${id}`;
	const isImage = (t: string) => /^image\//i.test(t);
	/** Photos this server cannot reach (MOBILE_FILES_DIR not set, or the file is gone). */
	let broken = $state<Record<string, true>>({});
	const fail = (id: string) => (broken[id] = true);
	const meter = (v: number | null) => (v == null ? '' : formatNumber(Math.round(v)));

	/** ReportMobile_01. */
	const columns: DataTableColumn[] = [
		{ key: 'tgl', label: 'Tanggal Aktivitas', sortable: true, type: 'date', hideable: false },
		{ key: 'visit', label: 'Visit', sortable: true, type: 'number', align: 'right' },
		{ key: 'call', label: 'Call', sortable: true, type: 'number', align: 'right' },
		{ key: 'isOpen', label: 'Open ?' },
		{ key: 'createdAt', label: 'Dibuat', sortable: true, type: 'date' }
	];

	function go(absen: string | null) {
		const url = new URL(pageState.url);
		if (absen) url.searchParams.set('absen', absen);
		else url.searchParams.delete('absen');
		return goto(url, { keepFocus: true, noScroll: true });
	}

	/* --- Detail popup: the day's Visit and Call ------------------------------------------------- */
	let hariOpen = $state(false);
	async function openHari(item: MobileTanggal) {
		if (data.selected?.id !== item.id) await go(item.id);
		tab = item.visit === 0 && item.call > 0 ? 'Call' : 'Visit';
		hariOpen = true;
	}
	const closeHari = (open: boolean) => {
		if (!open && data.selected && !detailOpen) go(null);
	};

	let tab = $state<AktivitasTipe>('Visit');
	const list = $derived(tab === 'Visit' ? data.visits : data.calls);

	/* --- Pilih Tanggal ------------------------------------------------------------------------- */
	let pilihOpen = $state(false);
	let saving = $state(false);
	let f = $state({ tglStart: '', tglEnd: '' });
	function openPilih() {
		f = { ...data.pilihan };
		pilihOpen = true;
	}

	/* --- Lihat Data ------------------------------------------------------------------------------ */
	let detail = $state<{ tipe: AktivitasTipe; row: MobileAktivitas } | null>(null);
	let detailOpen = $state(false);
	function openDetail(row: MobileAktivitas) {
		detail = { tipe: tab, row };
		detailOpen = true;
	}

	let preview = $state<string | null>(null);
	const print = (t: AktivitasTipe) => (preview = `${base}/cetak/${t.toLowerCase()}`);
</script>

<svelte:head>
	<title>Aktivitas Mobile — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Aktivitas">
	{#snippet actions()}
		<Button variant="outline" onclick={openPilih}><CalendarRange /> Pilih Tanggal</Button>
		<Button variant="outline" onclick={() => print('Visit')}><Printer /> Print Visit</Button>
		<Button variant="outline" onclick={() => print('Call')}><Printer /> Print Call</Button>
		<Button variant="outline" onclick={() => invalidateAll()}><RefreshCw /> Refresh</Button>
	{/snippet}
</PageHeader>

<section class="mt-4 overflow-hidden rounded-md border">
	<div class="border-b bg-muted/40 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Pilihan Tanggal</div>
	<dl class="grid gap-x-6 gap-y-2 px-3 py-3 text-sm sm:grid-cols-4">
		<div><dt class="text-xs text-muted-foreground">Mulai Tanggal</dt><dd class="font-medium">{tglMobile(data.pilihan.tglStart)}</dd></div>
		<div><dt class="text-xs text-muted-foreground">Sampai Dengan</dt><dd class="font-medium">{tglMobile(data.pilihan.tglEnd)}</dd></div>
	</dl>
</section>

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Tanggal Aktivitas <span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[10, 20, 50]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		searchPlaceholder="Cari tanggal..."
	>
		{#snippet row(item: MobileTanggal)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => openHari(item)} data-state={data.selected?.id === item.id ? 'selected' : undefined} class="cursor-default">
							<TableCell class="font-medium whitespace-nowrap">{tglMobile(item.tgl)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.visit)}</TableCell>
							<TableCell class="text-right tabular-nums">{formatNumber(item.call)}</TableCell>
							<TableCell>{#if item.isOpen}<Check class="size-4" />{/if}</TableCell>
							<TableCell class="whitespace-nowrap">{tglMobile(item.createdAt)}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openHari(item)}><Eye /> Lihat Detail</ContextMenu.Item>
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">Klik dua kali atau klik kanan → Lihat Detail untuk melihat Visit dan Call hari itu.</p>
</div>

<Dialog.Root bind:open={hariOpen} onOpenChange={closeHari}>
	<Dialog.Content class="max-h-[92vh] min-w-0 grid-cols-1 overflow-y-auto sm:max-w-[min(1100px,95vw)]">
		<Dialog.Header>
			<Dialog.Title>Aktivitas {tglMobile(data.selected?.tgl ?? '')}</Dialog.Title>
			<Dialog.Description>Visit {data.visits.length} · Call {data.calls.length}</Dialog.Description>
		</Dialog.Header>
		{#if data.selected}
			<div>
				<div class="flex border-b">
					{#each [{ t: 'Visit' as const, n: data.visits.length }, { t: 'Call' as const, n: data.calls.length }] as x (x.t)}
						<button
							type="button"
							class={['-mb-px border-b-2 px-4 py-2 text-sm font-medium', tab === x.t ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground']}
							onclick={() => (tab = x.t)}>{x.t} ({x.n})</button
						>
					{/each}
				</div>
				<div class="max-h-[60vh] overflow-auto rounded-b-md border border-t-0">
					<table class="w-full text-sm">
						<thead class="bg-background">
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-3 py-2 font-medium">User Name</th>
								{#if tab === 'Visit'}
									<th class="px-3 py-2 font-medium">Foto</th>
									<th class="px-3 py-2 font-medium">Tgl Check In</th>
									<th class="px-3 py-2 font-medium">Tgl Check Out</th>
									<th class="px-3 py-2 text-right font-medium">Deviasi (M)</th>
								{/if}
								<th class="px-3 py-2 font-medium">Nama Instansi</th>
								<th class="px-3 py-2 font-medium">{tab === 'Visit' ? 'Tgl Deskripsi' : 'Tgl Call'}</th>
								<th class="px-3 py-2 font-medium">Judul Aktivitas</th>
								{#if tab === 'Call'}<th class="px-3 py-2 font-medium">Berkas</th>{/if}
							</tr>
						</thead>
						<tbody>
							{#each list as r (r.id)}
								<tr class="cursor-pointer border-b last:border-0 hover:bg-muted/50" onclick={() => openDetail(r)}>
									<td class="px-3 py-1.5 font-medium whitespace-nowrap">{r.userName}</td>
									{#if tab === 'Visit'}
										{@const foto = r.files.find((x) => isImage(x.contentType))}
										<td class="px-3 py-1.5">
											{#if foto && !broken[foto.id]}
												<img
													src={fileUrl(foto.id)}
													alt="Foto {r.userName}"
													loading="lazy"
													class="size-12 rounded border bg-muted object-cover"
													onerror={() => fail(foto.id)}
												/>
											{:else}
												<ImageOff class="size-4 text-muted-foreground" aria-label={foto ? 'Foto tidak tersedia di server' : 'Tanpa foto'} />
											{/if}
										</td>
										<td class="px-3 py-1.5 whitespace-nowrap">{tglMobile(r.tglFoto)}</td>
										<td class="px-3 py-1.5 whitespace-nowrap">{tglMobile(r.tglFotoOut)}</td>
										<td class="px-3 py-1.5 text-right tabular-nums">{meter(r.deviasi)}</td>
									{/if}
									<td class="max-w-[320px] truncate px-3 py-1.5" title={r.customerName}>{r.customerName || r.customerId}</td>
									<td class="px-3 py-1.5 whitespace-nowrap">{tglMobile(r.tglDeskripsi)}</td>
									<td class="px-3 py-1.5">{r.judul}</td>
									{#if tab === 'Call'}<td class="px-3 py-1.5 tabular-nums">{r.files.length || ''}</td>{/if}
								</tr>
							{:else}
								<tr>
									<td colspan="9" class="px-3 py-6 text-center text-muted-foreground">
										Tidak ada {tab} pada tanggal ini.
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>
			<p class="text-xs text-muted-foreground">Klik baris untuk Lihat Data.</p>
		{/if}
		<Dialog.Footer>
			<Button
				variant="outline"
				onclick={() => {
					hariOpen = false;
					closeHari(false);
				}}>Tutup</Button
			>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={pilihOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Pilih Tanggal</Dialog.Title>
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
						const url = new URL(pageState.url);
						url.searchParams.delete('page');
						url.searchParams.delete('absen');
						await goto(url, { keepFocus: true, noScroll: true, invalidateAll: true });
					} else {
						toast.error(result.type === 'failure' ? ((result.data?.error as string) ?? 'Terjadi kesalahan.') : 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<div class="grid gap-1.5">
				<Label for="mob-tgl1">Mulai Tanggal *</Label>
				<DateField id="mob-tgl1" name="tglStart" bind:value={f.tglStart} required />
			</div>
			<div class="grid gap-1.5">
				<Label for="mob-tgl2">Sampai Dengan *</Label>
				<DateField id="mob-tgl2" name="tglEnd" bind:value={f.tglEnd} required />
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

<Dialog.Root bind:open={detailOpen}>
	<Dialog.Content class="sm:max-w-3xl">
		{#if detail}
			{@const r = detail.row}
			<Dialog.Header>
				<Dialog.Title>{detail.tipe} — {r.userName}</Dialog.Title>
				<Dialog.Description>{r.customerName || r.customerId}</Dialog.Description>
			</Dialog.Header>
			<div class="grid max-h-[70vh] gap-4 overflow-auto">
				<dl class="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1 text-sm">
					<dt class="text-muted-foreground">User Name</dt>
					<dd>{r.userName}</dd>
					<dt class="text-muted-foreground">Tanggal Rencana</dt>
					<dd>{tglMobile(data.selected?.tgl ?? '')}</dd>
					{#if detail.tipe === 'Visit'}
						<dt class="text-muted-foreground">Tgl Check In</dt>
						<dd>{tglMobile(r.tglFoto)}</dd>
						<dt class="text-muted-foreground">Tgl Check Out</dt>
						<dd>{tglMobile(r.tglFotoOut)}</dd>
						<dt class="text-muted-foreground">Deviasi (M)</dt>
						<dd>{meter(r.deviasi)}{#if r.deviasiOut != null}{' '}<span class="text-muted-foreground">· check out {meter(r.deviasiOut)}</span>{/if}</dd>
					{/if}
					<dt class="text-muted-foreground">Nama Instansi</dt>
					<dd>{r.customerName}{#if r.customerId}{' '}<span class="text-muted-foreground">({r.customerId})</span>{/if}</dd>
					<dt class="text-muted-foreground">{detail.tipe === 'Visit' ? 'Tgl Deskripsi' : 'Tgl Call'}</dt>
					<dd>{tglMobile(r.tglDeskripsi)}</dd>
					<dt class="text-muted-foreground">Tgl Edit</dt>
					<dd>{tglMobile(r.dateEdit)}</dd>
					<dt class="text-muted-foreground">Judul Aktivitas</dt>
					<dd>{r.judul}</dd>
					<dt class="text-muted-foreground">Deskripsi</dt>
					<dd class="whitespace-pre-wrap">{r.deskripsi}</dd>
				</dl>
				<div>
					<h3 class="mb-2 text-sm font-semibold">{detail.tipe === 'Visit' ? 'Foto' : 'Berkas'}</h3>
					{#if r.files.length === 0}
						<p class="text-sm text-muted-foreground">Tidak ada {detail.tipe === 'Visit' ? 'foto' : 'berkas'}.</p>
					{:else if detail.tipe === 'Visit'}
						<div class="flex flex-wrap gap-3">
							{#each r.files as x (x.id)}
								{#if broken[x.id]}
									<div class="flex items-center gap-2 rounded border px-3 py-2 text-sm text-muted-foreground">
										<ImageOff class="size-4" /> {x.fileName} — file tidak ada di server
									</div>
								{:else}
									<a href={fileUrl(x.id)} target="_blank" rel="noopener" title={x.fileName}>
										<img src={fileUrl(x.id)} alt={x.fileName} class="max-h-64 rounded border bg-muted object-contain" onerror={() => fail(x.id)} />
									</a>
								{/if}
							{/each}
						</div>
					{:else}
						<ul class="grid gap-1 text-sm">
							{#each r.files as x (x.id)}
								<li class="flex items-center gap-2">
									<FileText class="size-4 text-muted-foreground" />
									<a class="underline-offset-2 hover:underline" href={fileUrl(x.id)} target="_blank" rel="noopener">{x.fileName || `Berkas ${x.id}`}</a>
									<span class="text-muted-foreground">· diunggah {tglMobile(x.uploadedAt)}</span>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</div>
			<Dialog.Footer>
				<Button variant="outline" onclick={() => (detailOpen = false)}>Tutup</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<PrintPreviewDialog bind:src={preview} title="Laporan Aktivitas" />
