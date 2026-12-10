<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page as pageState } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import DateField from '$lib/components/shared/date-field.svelte';
	import LookupPickerDialog from '$lib/components/shared/lookup-picker-dialog.svelte';
	import { DataTable, type DataTableColumn } from '$lib/components/data-table';
	import { TableCell, TableRow } from '$lib/components/ui/table';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Textarea } from '$lib/components/ui/textarea';
	import { toast } from '$lib/components/ui/sonner';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Check from '@lucide/svelte/icons/check';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import FileText from '@lucide/svelte/icons/file-text';
	import Search from '@lucide/svelte/icons/search';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatNumber } from '$lib/format';
	import { todayIso } from '$lib/field-format';
	import { exportLoader } from '$lib/table-filter';
	import { isImage, type Aktivitas, type AktivitasPageData } from '$lib/types/aktivitas-harian';

	/** Aktivitas Harian / Aktivitas Harian Salesman (tSalesAktivitasHarian form1 / form2). */
	let {
		data,
		base,
		title
	}: {
		data: AktivitasPageData;
		base: string;
		title: string;
	} = $props();

	const isSalesman = $derived(data.mode === 'salesman');
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.slice(0, 10).split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};
	const tglJam = (iso: string) => {
		if (!iso) return '';
		const d = new Date(iso);
		return `${tgl(iso)} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
	};
	const berkasUrl = (item: Aktivitas, download = false) => `${base}/berkas/${item.id}${download ? '?download=1' : ''}`;

	/** tSalesAktivitasHarian1/2 grid1. */
	const columns: DataTableColumn[] = [
		{ key: 'berkas', label: 'Berkas', hideable: false },
		{ key: 'tgl', label: 'Tgl Aktivitas', sortable: true, type: 'date' },
		{ key: 'customerName', label: 'Nama Customer', sortable: true, filter: 'text' },
		{ key: 'namaSalesman', label: 'Nama Salesman', sortable: true, filter: 'text', groupable: true },
		{ key: 'judul', label: 'Judul', sortable: true, filter: 'text' },
		{ key: 'createdAt', label: 'Tgl Data Entry', sortable: true, type: 'date' },
		{ key: 'createdBy', label: 'Di Entry Oleh', sortable: true, filter: 'text' }
	];
	const loadExportRows = $derived(exportLoader<Aktivitas>(`${base}/export`, () => pageState.url.search));

	/* --- Form ---------------------------------------------------------------------------------- */
	let formOpen = $state(false);
	let item = $state<Aktivitas | null>(null);
	let saving = $state(false);
	let f = $state({ tgl: '', salesmanId: '', customerId: '', customerName: '', judul: '', deskripsi: '' });
	let fileName = $state('');
	let hapusBerkas = $state(false);
	let fileInput = $state<HTMLInputElement>();
	let custOpen = $state(false);
	const custRows = $derived(data.customers.map((c) => ({ customerId: c.value, customerName: c.label })));

	function openForm(row: Aktivitas | null) {
		item = row;
		f = {
			tgl: row?.tgl ?? todayIso(),
			salesmanId: row?.salesmanId ?? (isSalesman ? (data.linked?.value ?? '') : ''),
			customerId: row?.customerId ?? '',
			customerName: row?.customerName ?? '',
			judul: row?.judul ?? '',
			deskripsi: row?.deskripsi ?? ''
		};
		fileName = '';
		hapusBerkas = false;
		formOpen = true;
	}
	const salesmanLabel = $derived(data.salesmen.find((o) => o.value === f.salesmanId)?.label ?? (item?.namaSalesman || 'Pilih salesman…'));

	/* --- Delete / Proses ------------------------------------------------------------------------ */
	let target = $state<Aktivitas | null>(null);
	let pending = $state<'remove' | 'proses'>('proses');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let actionForm = $state<HTMLFormElement>();
	function ask(action: 'remove' | 'proses', row: Aktivitas) {
		pending = action;
		target = row;
		confirmOpen = true;
	}

	/* --- File preview ------------------------------------------------------------------------- */
	let previewOpen = $state(false);
	let preview = $state<Aktivitas | null>(null);
	function openPreview(row: Aktivitas) {
		if (!row.fileName) return;
		if (!isImage(row.contentType)) {
			window.open(berkasUrl(row), '_blank');
			return;
		}
		preview = row;
		previewOpen = true;
	}
	const kb = (bytes: number) => (bytes >= 1024 * 1024 ? `${formatNumber(Math.round((bytes / 1024 / 1024) * 10) / 10)} MB` : `${formatNumber(Math.ceil(bytes / 1024))} KB`);
</script>

<svelte:head>
	<title>{title} — Jaya Kelana ERP System</title>
</svelte:head>

{#snippet thumb(row: Aktivitas)}
	{#if !row.fileName}
		<span class="text-xs text-muted-foreground">-</span>
	{:else if isImage(row.contentType)}
		<button type="button" class="block" title={row.fileName} onclick={() => openPreview(row)}>
			<img src={berkasUrl(row)} alt={row.fileName} loading="lazy" class="h-10 w-14 rounded border object-cover" />
		</button>
	{:else}
		<a href={berkasUrl(row)} target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-xs text-primary hover:underline" title={row.fileName}>
			<FileText class="size-4" /><span class="max-w-[90px] truncate">{row.fileName}</span>
		</a>
	{/if}
{/snippet}

<PageHeader {title}>
	{#snippet actions()}
		<Button onclick={() => openForm(null)} disabled={isSalesman && !data.linked}><Plus /> Tambah Aktivitas</Button>
	{/snippet}
</PageHeader>

{#if data.memberId === 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun, jadi tidak ada data yang tampil. Hubungi Administrator.
	</div>
{:else if isSalesman && !data.linked}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		User anda belum terhubung dengan Daftar Salesman. Harap hubungi pihak admin (Sales › Master › Link Salesman dari User).
	</div>
{/if}

<MemberPanel member={data.member} />

<div class="mt-4">
	<h2 class="mb-2 text-sm font-semibold tracking-wide uppercase">
		Aktivitas Harian{#if isSalesman && data.linked}<span class="font-normal text-muted-foreground normal-case"> — {data.linked.label}</span>{/if}
		<span class="text-muted-foreground">({formatNumber(data.result.total)})</span>
	</h2>
	<DataTable
		pageSizes={[20, 50, 100]}
		{columns}
		rows={data.result.rows}
		page={data.result.page}
		pageSize={data.result.pageSize}
		total={data.result.total}
		totalPages={data.result.totalPages}
		{loadExportRows}
		searchPlaceholder="Cari customer, salesman, judul, nama file..."
	>
		{#snippet row(row: Aktivitas)}
			<ContextMenu.Root>
				<ContextMenu.Trigger>
					{#snippet child({ props })}
						<TableRow {...props} ondblclick={() => openForm(row)} class="cursor-default">
							<TableCell class="py-1.5">{@render thumb(row)}</TableCell>
							<TableCell class="whitespace-nowrap">{tgl(row.tgl)}</TableCell>
							<TableCell class="max-w-[260px] truncate" title={row.customerName}>{row.customerName}</TableCell>
							<TableCell>{row.namaSalesman}</TableCell>
							<TableCell class="max-w-[320px] truncate" title={row.judul}>{row.judul}</TableCell>
							<TableCell class="whitespace-nowrap">{tglJam(row.createdAt)}</TableCell>
							<TableCell>{row.createdBy}</TableCell>
						</TableRow>
					{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content>
					<ContextMenu.Item onSelect={() => openForm(row)}><Pencil /> Edit</ContextMenu.Item>
					{#if row.fileName}<ContextMenu.Item onSelect={() => openPreview(row)}><Paperclip /> Lihat Berkas</ContextMenu.Item>{/if}
					<ContextMenu.Item onSelect={() => ask('proses', row)}><Check /> Proses</ContextMenu.Item>
					<ContextMenu.Separator />
					<ContextMenu.Item class="text-destructive" onSelect={() => ask('remove', row)}><Trash /> Delete</ContextMenu.Item>
				</ContextMenu.Content>
			</ContextMenu.Root>
		{/snippet}
	</DataTable>
	<p class="mt-2 text-xs text-muted-foreground">
		Aktivitas yang Anda entry dan belum diproses. Klik kanan → Edit / Lihat Berkas / Proses / Delete, atau klik dua kali untuk Edit.
	</p>
</div>

<Dialog.Root bind:open={formOpen}>
	<Dialog.Content class="max-h-[94vh] grid-cols-1 overflow-y-auto sm:max-w-3xl">
		<Dialog.Header>
			<Dialog.Title>{item ? 'Edit Aktivitas' : 'Tambah Aktivitas'}</Dialog.Title>
			<Dialog.Description>{isSalesman ? `Aktivitas salesman ${data.linked?.label ?? ''}.` : 'Aktivitas harian salesman ke customer.'}</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/save"
			enctype="multipart/form-data"
			class="grid min-w-0 gap-5"
			use:enhance={({ cancel }) => {
				if (!f.customerId) {
					toast.error('Customer wajib dipilih.');
					cancel();
					return;
				}
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success(item ? 'Aktivitas diperbarui.' : 'Aktivitas ditambahkan.');
						formOpen = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					} else if (result.type === 'error') {
						toast.error('Gagal mengirim data. File mungkin terlalu besar.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={item?.id ?? ''} />
			<input type="hidden" name="salesmanId" value={f.salesmanId} />
			<input type="hidden" name="customerId" value={f.customerId} />
			<input type="hidden" name="hapusBerkas" value={hapusBerkas ? '1' : ''} />
			<div class="grid gap-5 md:grid-cols-2">
				<section class="grid content-start gap-3">
					<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Data Umum</h3>
					<div class="grid min-w-0 gap-1.5">
						<Label for="ah-tgl">Tgl Aktivitas *</Label>
						<DateField id="ah-tgl" name="tgl" bind:value={f.tgl} required />
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label>Salesman *</Label>
						{#if isSalesman}
							<div class="truncate rounded-md border bg-muted px-3 py-2 text-sm">{data.linked?.label ?? '-'}</div>
						{:else}
							<Select.Root type="single" value={f.salesmanId} onValueChange={(v) => (f.salesmanId = v)}>
								<Select.Trigger class="w-full min-w-0"><span class="truncate">{salesmanLabel}</span></Select.Trigger>
								<Select.Content>
									{#each data.salesmen as o (o.value)}<Select.Item value={o.value} label={o.label} />{/each}
								</Select.Content>
							</Select.Root>
						{/if}
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label>Customer *</Label>
						<Button type="button" variant="outline" class="w-full min-w-0 justify-between" onclick={() => (custOpen = true)}>
							<span class="truncate">{f.customerId ? f.customerName : 'Pilih customer…'}</span>
							<Search class="opacity-60" />
						</Button>
					</div>
				</section>
				<section class="grid content-start gap-3">
					<h3 class="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Aktivitas</h3>
					<div class="grid min-w-0 gap-1.5">
						<Label for="ah-judul">Judul *</Label>
						<Input id="ah-judul" name="judul" bind:value={f.judul} maxlength={100} class="uppercase" />
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label for="ah-desk">Deskripsi *</Label>
						<Textarea id="ah-desk" name="deskripsi" bind:value={f.deskripsi} rows={8} maxlength={8000} />
					</div>
					<div class="grid min-w-0 gap-1.5">
						<Label for="ah-berkas">Berkas</Label>
						{#if item?.fileName && !hapusBerkas && !fileName}
							<div class="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
								{#if isImage(item.contentType)}<img src={berkasUrl(item)} alt="" class="h-10 w-14 rounded border object-cover" />{:else}<FileText class="size-4" />{/if}
								<a href={berkasUrl(item)} target="_blank" rel="noopener" class="min-w-0 flex-1 truncate text-primary hover:underline">{item.fileName}</a>
								<span class="text-xs text-muted-foreground">{kb(item.length)}</span>
								<Button type="button" size="sm" variant="ghost" class="text-destructive" onclick={() => (hapusBerkas = true)}>Hapus</Button>
							</div>
						{/if}
						<input
							bind:this={fileInput}
							id="ah-berkas"
							name="berkas"
							type="file"
							accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx"
							class="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-muted file:px-3 file:py-1.5 file:text-sm"
							onchange={(e) => (fileName = (e.currentTarget as HTMLInputElement).files?.[0]?.name ?? '')}
						/>
						<p class="text-xs text-muted-foreground">
							Foto, PDF, Word atau Excel, maksimal 10 MB.{#if item?.fileName && (fileName || hapusBerkas)}
								{fileName ? ' Berkas lama akan diganti.' : ' Berkas lama akan dihapus saat disimpan.'}
								<button
									type="button"
									class="text-primary hover:underline"
									onclick={() => {
										hapusBerkas = false;
										fileName = '';
										if (fileInput) fileInput.value = '';
									}}>Batal</button
								>{/if}
						</p>
					</div>
				</section>
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (formOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<LookupPickerDialog
	bind:open={custOpen}
	title="Pilih Customer"
	rows={custRows}
	keyField="customerId"
	selectedKey={f.customerId}
	allowClear={false}
	columns={[
		{ key: 'customerId', label: 'Customer ID' },
		{ key: 'customerName', label: 'Nama Customer' }
	]}
	onSelect={(r) => {
		if (!r) return;
		f.customerId = r.customerId;
		f.customerName = r.customerName;
	}}
/>

<Dialog.Root bind:open={previewOpen}>
	<Dialog.Content class="grid-cols-1 sm:max-w-[min(1000px,95vw)]">
		<Dialog.Header>
			<Dialog.Title class="truncate">{preview?.fileName}</Dialog.Title>
			<Dialog.Description>{preview ? `${preview.customerName} · ${tgl(preview.tgl)} · ${preview.judul}` : ''}</Dialog.Description>
		</Dialog.Header>
		{#if preview}
			<img src={berkasUrl(preview)} alt={preview.fileName} class="max-h-[70vh] w-full rounded-md object-contain" />
		{/if}
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (previewOpen = false)}>Tutup</Button>
			{#if preview}<Button href={berkasUrl(preview, true)}>Download</Button>{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<form
	bind:this={actionForm}
	method="POST"
	action={`?/${pending}`}
	class="hidden"
	use:enhance={() => {
		busy = true;
		const action = pending;
		return async ({ result }) => {
			busy = false;
			confirmOpen = false;
			if (result.type === 'success') {
				toast.success(action === 'proses' ? 'Aktivitas diproses.' : 'Aktivitas dihapus.');
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="id" value={target?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={pending === 'proses' ? 'Apakah Aktivitas Harian ini mau di Proses?' : 'Hapus aktivitas?'}
	description={target
		? pending === 'proses'
			? `${target.judul} (${target.customerName}, ${tgl(target.tgl)}) selesai dan tidak tampil lagi di daftar.`
			: `${target.judul} (${target.customerName}, ${tgl(target.tgl)})${target.fileName ? ' beserta berkasnya' : ''} akan dihapus.`
		: ''}
	confirmLabel={pending === 'proses' ? 'Proses' : 'Hapus'}
	cancelLabel="Batal"
	loading={busy}
	onConfirm={() => actionForm?.requestSubmit()}
/>
