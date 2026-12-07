<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Textarea } from '$lib/components/ui/textarea';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { toast } from '$lib/components/ui/sonner';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import PrintPreviewDialog from '$lib/components/shared/print-preview-dialog.svelte';
	import Printer from '@lucide/svelte/icons/printer';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Ban from '@lucide/svelte/icons/ban';
	import Trash from '@lucide/svelte/icons/trash-2';
	import UserRoundCog from '@lucide/svelte/icons/user-round-cog';
	import FileText from '@lucide/svelte/icons/file-text';
	import Download from '@lucide/svelte/icons/download';
	import { formatNumber } from '$lib/format';
	import type { CustomerDetail, Option } from '$lib/types/customer';

	let { detail, salesmen, canDeleteLog }: { detail: CustomerDetail; salesmen: Option[]; canDeleteLog: boolean } = $props();

	type Kontak = CustomerDetail['kontak'][number];
	type Limit = CustomerDetail['kreditLimit'][number];
	type Log = CustomerDetail['log'][number];

	let tab = $state<'kontak' | 'limit' | 'log' | 'berkas'>('kontak');
	/** Print (mCustomerSales3 → rpt_sales_CustCP.mrt): the customer's active contacts. */
	let printSrc = $state<string | null>(null);

	/* Berkas - Call: thumbnails for images, a file link otherwise; click opens the preview. */
	type Berkas = CustomerDetail['berkas'][number];
	const berkasUrl = (b: Berkas, download = false) => `/sales/master/customer/berkas/${b.id}${download ? '?download=1' : ''}`;
	const isImage = (b: Berkas) => /^image\/(jpeg|png|gif|webp)$/i.test(b.contentType);
	let preview = $state<Berkas | null>(null);
	let previewOpen = $state(false);
	/* Files the mobile server keeps out of reach show a placeholder instead of a broken image. */
	let broken = $state<Record<string, boolean>>({});

	/* One dialog for every detail form; `mode` says which fields it shows and which action it posts to. */
	type Mode = { kind: 'kontak'; row: Kontak | null } | { kind: 'limit'; row: Limit } | { kind: 'log'; row: Log | null } | { kind: 'salesman' };
	let mode = $state<Mode | null>(null);
	let formOpen = $state(false);
	let saving = $state(false);
	let limitValue = $state<number | null>(0);
	let salesmanId = $state('');

	function openForm(m: Mode) {
		mode = m;
		if (m.kind === 'limit') limitValue = m.row.kreditLimit;
		if (m.kind === 'salesman') salesmanId = salesmen.some((o) => o.value === detail.salesmanId) ? detail.salesmanId : '';
		formOpen = true;
	}

	const ACTION = { kontak: 'kontakSave', limit: 'limitSave', log: 'logSave', salesman: 'moveSalesman' } as const;
	const title = $derived.by(() => {
		if (!mode) return '';
		if (mode.kind === 'kontak') return mode.row ? 'Edit Kontak Person' : 'Tambah Kontak Person';
		if (mode.kind === 'limit') return `Kredit Limit — ${mode.row.namaPrinsipal}`;
		if (mode.kind === 'log') return mode.row ? 'Edit Log Customer' : 'Tambah Log Customer';
		return 'Pindah Salesman';
	});
	const lineId = $derived(mode && mode.kind !== 'salesman' && mode.row ? mode.row.id : '');

	/* Non Aktif (kontak) and Hapus (log) go through a confirmation, then a hidden form. */
	let confirm = $state<{ action: 'kontakOff' | 'logDelete'; id: string; title: string; text: string; label: string } | null>(null);
	let confirmOpen = $state(false);
	let confirmLoading = $state(false);
	let confirmForm = $state<HTMLFormElement>();

	const totalLimit = $derived(detail.kreditLimit.reduce((sum, l) => sum + l.kreditLimit, 0));

	function submitted(message: string) {
		return () => {
			saving = true;
			return async ({ result }: { result: import('@sveltejs/kit').ActionResult }) => {
				saving = false;
				if (result.type === 'success') {
					toast.success(message);
					formOpen = false;
					await invalidateAll();
				} else if (result.type === 'failure') {
					toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
				}
			};
		};
	}
	const savedMessage = $derived(
		!mode ? '' : mode.kind === 'salesman' ? 'Salesman dipindahkan.' : mode.kind === 'limit' || mode.row ? 'Data diperbarui.' : 'Data ditambahkan.'
	);
</script>

<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
	<h2 class="text-sm font-semibold tracking-wide uppercase">
		{detail.customerId} — {detail.customerName}
	</h2>
	<div class="flex items-center gap-2 text-sm">
		<span class="text-muted-foreground">Salesman:</span>
		<span class="font-medium">{detail.namaSalesman || '-'}</span>
		<Button size="sm" variant="outline" onclick={() => openForm({ kind: 'salesman' })}>
			<UserRoundCog />
			Pindah Salesman
		</Button>
	</div>
</div>

<div class="flex items-end justify-between gap-2 border-b">
	<nav class="flex gap-1">
		{#each [['kontak', `Kontak Person (${detail.kontak.length})`], ['limit', `Kredit Limit per Prinsipal (${detail.kreditLimit.length})`], ['log', `Log Customer (${detail.log.length})`], ['berkas', `Berkas - Call (${detail.berkas.length})`]] as [key, label] (key)}
			<button
				type="button"
				onclick={() => (tab = key as typeof tab)}
				class={[
					'-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
					tab === key ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
				]}
			>
				{label}
			</button>
		{/each}
	</nav>
	{#if tab === 'kontak' || tab === 'log'}
		<Button size="sm" class="mb-1" onclick={() => openForm(tab === 'kontak' ? { kind: 'kontak', row: null } : { kind: 'log', row: null })}>
			<Plus />
			Tambah
		</Button>
	{/if}
	{#if tab === 'kontak'}
		<Button size="sm" variant="outline" class="mb-1" onclick={() => (printSrc = `/sales/master/customer/cetak-cp/${encodeURIComponent(detail.customerId)}`)}>
			<Printer />
			Print
		</Button>
	{/if}
</div>

{#snippet menu(items: { label: string; icon: typeof Pencil; danger?: boolean; run: () => void }[])}
	<ContextMenu.Content>
		{#each items as m (m.label)}
			<ContextMenu.Item class={m.danger ? 'text-destructive' : ''} onSelect={m.run}>
				<m.icon />
				{m.label}
			</ContextMenu.Item>
		{/each}
	</ContextMenu.Content>
{/snippet}

<p class="mt-2 text-xs text-muted-foreground">
	{tab === 'berkas' ? 'Berkas yang dikirim dari aplikasi mobile saat kunjungan (Call). Klik berkas untuk melihatnya.' : 'Klik kanan baris untuk Edit; klik dua kali juga membuka Edit.'}
</p>
<div class="overflow-x-auto">
	<table class="w-full text-sm">
		{#if tab === 'kontak'}
			<thead>
				<tr class="border-b text-left text-muted-foreground">
					<th class="px-3 py-2 font-medium">Kontak Person</th><th class="px-3 py-2 font-medium">No. Telp</th>
					<th class="px-3 py-2 font-medium">Jabatan</th><th class="px-3 py-2 font-medium">Email</th>
					<th class="px-3 py-2 text-center font-medium">Aktif</th>
				</tr>
			</thead>
			<tbody>
				{#each detail.kontak as k (k.id)}
					{@const edit = () => openForm({ kind: 'kontak', row: k })}
					<ContextMenu.Root>
						<ContextMenu.Trigger>
							{#snippet child({ props })}
								<tr {...props} ondblclick={edit} class={['border-b last:border-0 hover:bg-muted/50', !k.aktif && 'text-muted-foreground']}>
									<td class="px-3 py-2">{k.kontakPerson}</td><td class="px-3 py-2">{k.phone}</td>
									<td class="px-3 py-2">{k.jabatan}</td><td class="px-3 py-2">{k.email}</td>
									<td class="px-3 py-2 text-center"><Checkbox checked={k.aktif} disabled /></td>
								</tr>
							{/snippet}
						</ContextMenu.Trigger>
						{@render menu([
							{ label: 'Edit', icon: Pencil, run: edit },
							...(k.aktif
								? [
										{
											label: 'Non Aktif',
											icon: Ban,
											danger: true,
											run: () => {
												confirm = { action: 'kontakOff', id: k.id, title: 'Non aktifkan kontak person?', text: `${k.kontakPerson} akan dinonaktifkan.`, label: 'Non Aktif' };
												confirmOpen = true;
											}
										}
									]
								: [])
						])}
					</ContextMenu.Root>
				{:else}
					<tr><td colspan="5" class="px-3 py-6 text-center text-muted-foreground">Belum ada kontak person.</td></tr>
				{/each}
			</tbody>
		{:else if tab === 'limit'}
			<thead>
				<tr class="border-b text-left text-muted-foreground">
					<th class="px-3 py-2 font-medium">Prinsipal</th><th class="px-3 py-2 font-medium">Nama Prinsipal</th>
					<th class="px-3 py-2 text-right font-medium">Kredit Limit</th>
				</tr>
			</thead>
			<tbody>
				{#each detail.kreditLimit as l (l.id)}
					{@const edit = () => openForm({ kind: 'limit', row: l })}
					<ContextMenu.Root>
						<ContextMenu.Trigger>
							{#snippet child({ props })}
								<tr {...props} ondblclick={edit} class="border-b hover:bg-muted/50">
									<td class="px-3 py-2">{l.prinsipalId}</td><td class="px-3 py-2">{l.namaPrinsipal}</td>
									<td class="px-3 py-2 text-right tabular-nums">{formatNumber(l.kreditLimit)}</td>
								</tr>
							{/snippet}
						</ContextMenu.Trigger>
						{@render menu([{ label: 'Edit', icon: Pencil, run: edit }])}
					</ContextMenu.Root>
				{:else}
					<tr><td colspan="3" class="px-3 py-6 text-center text-muted-foreground">Belum ada kredit limit.</td></tr>
				{/each}
			</tbody>
			{#if detail.kreditLimit.length > 0}
				<tfoot>
					<tr class="font-medium">
						<td class="px-3 py-2" colspan="2">Total</td>
						<td class="px-3 py-2 text-right tabular-nums">{formatNumber(totalLimit)}</td>
					</tr>
				</tfoot>
			{/if}
		{:else if tab === 'log'}
			<thead>
				<tr class="border-b text-left text-muted-foreground">
					<th class="px-3 py-2 font-medium">Log</th><th class="px-3 py-2 font-medium">User Input</th>
					<th class="px-3 py-2 font-medium">Tgl Input</th><th class="px-3 py-2 font-medium">User Edit</th>
					<th class="px-3 py-2 font-medium">Tgl Edit</th>
				</tr>
			</thead>
			<tbody>
				{#each detail.log as g (g.id)}
					{@const edit = () => openForm({ kind: 'log', row: g })}
					<ContextMenu.Root>
						<ContextMenu.Trigger>
							{#snippet child({ props })}
								<tr {...props} ondblclick={edit} class="border-b align-top last:border-0 hover:bg-muted/50">
									<td class="px-3 py-2 whitespace-pre-line">{g.keterangan}</td><td class="px-3 py-2">{g.userCreate}</td>
									<td class="px-3 py-2 whitespace-nowrap">{g.dateCreate || '-'}</td>
									<td class="px-3 py-2">{g.userEdit}</td>
									<td class="px-3 py-2 whitespace-nowrap">{g.dateEdit || '-'}</td>
								</tr>
							{/snippet}
						</ContextMenu.Trigger>
						{@render menu([
							{ label: 'Edit', icon: Pencil, run: edit },
							...(canDeleteLog
								? [
										{
											label: 'Hapus',
											icon: Trash,
											danger: true,
											run: () => {
												confirm = { action: 'logDelete', id: g.id, title: 'Hapus log?', text: 'Baris log ini dihapus permanen.', label: 'Hapus' };
												confirmOpen = true;
											}
										}
									]
								: [])
						])}
					</ContextMenu.Root>
				{:else}
					<tr><td colspan="5" class="px-3 py-6 text-center text-muted-foreground">Belum ada log.</td></tr>
				{/each}
			</tbody>
		{:else if tab === 'berkas'}
			<thead>
				<tr class="border-b text-left text-muted-foreground">
					<th class="px-3 py-2 font-medium">User Name</th><th class="px-3 py-2 font-medium">Foto</th>
					<th class="px-3 py-2 font-medium">Tgl Upload File</th><th class="px-3 py-2 font-medium">Judul Aktivitas</th>
					<th class="px-3 py-2 font-medium">Deskripsi</th><th class="px-3 py-2 font-medium">Tanggal Rencana</th>
				</tr>
			</thead>
			<tbody>
				{#each detail.berkas as b (b.id)}
					<tr class="border-b align-top last:border-0 hover:bg-muted/50">
						<td class="px-3 py-2">{b.userName}</td>
						<td class="px-3 py-2">
							{#if !b.hasFile}
								<span class="text-muted-foreground">-</span>
							{:else}
								<button
									type="button"
									class="flex items-center gap-1.5 text-left text-primary hover:underline"
									onclick={() => {
										preview = b;
										previewOpen = true;
									}}
								>
									{#if isImage(b) && !broken[b.id]}
										<img
											src={berkasUrl(b)}
											alt={b.fileName}
											loading="lazy"
											class="h-12 w-16 rounded border object-cover"
											onerror={() => (broken[b.id] = true)}
										/>
									{:else}
										<FileText class="size-4 shrink-0" /><span class="max-w-40 truncate" title={b.fileName}>{b.fileName || 'Berkas'}</span>
									{/if}
								</button>
							{/if}
						</td>
						<td class="px-3 py-2 whitespace-nowrap">{b.tglUpload || '-'}</td>
						<td class="px-3 py-2">{b.judul || '-'}</td>
						<td class="px-3 py-2 whitespace-pre-line">{b.deskripsi || '-'}</td>
						<td class="px-3 py-2 whitespace-nowrap">{b.tglRencana || '-'}</td>
					</tr>
				{:else}
					<tr><td colspan="6" class="px-3 py-6 text-center text-muted-foreground">Belum ada berkas dari aplikasi mobile.</td></tr>
				{/each}
			</tbody>
		{/if}
	</table>
</div>

<Dialog.Root bind:open={previewOpen}>
	<Dialog.Content class="sm:max-w-3xl">
		<Dialog.Header>
			<Dialog.Title>Berkas - Call</Dialog.Title>
			<Dialog.Description>
				{preview?.userName} · {preview?.tglUpload}{#if preview?.judul} · {preview.judul}{/if}
			</Dialog.Description>
		</Dialog.Header>
		{#if preview}
			{#if isImage(preview) && !broken[preview.id]}
				<img src={berkasUrl(preview)} alt={preview.fileName} class="max-h-[70vh] w-full rounded-md object-contain" />
			{:else if /pdf$/i.test(preview.contentType)}
				<iframe src={berkasUrl(preview)} title={preview.fileName} class="h-[70vh] w-full rounded-md border"></iframe>
			{:else}
				<p class="text-sm text-muted-foreground">
					{broken[preview.id] ? 'File tidak bisa dibuka dari server ini.' : 'Pratinjau tidak tersedia untuk jenis file ini.'}
				</p>
			{/if}
			{#if preview.deskripsi}<p class="text-sm whitespace-pre-line">{preview.deskripsi}</p>{/if}
			<Dialog.Footer>
				<Button variant="outline" href={berkasUrl(preview, true)}><Download />Unduh</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={formOpen}>
	<Dialog.Content class="sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>{title}</Dialog.Title>
			<Dialog.Description>{detail.customerId} — {detail.customerName}</Dialog.Description>
		</Dialog.Header>
		{#if mode}
			{#key mode}
				<form method="POST" action={`?/${ACTION[mode.kind]}`} use:enhance={submitted(savedMessage)} class="grid gap-4">
					<input type="hidden" name="customerId" value={detail.customerId} />
					<input type="hidden" name="lineId" value={lineId} />

					{#if mode.kind === 'kontak'}
						{@const r = mode.row}
						<div class="grid gap-1.5">
							<Label for="cp-nama">Kontak Person *</Label>
							<Input id="cp-nama" name="kontakPerson" value={r?.kontakPerson ?? ''} maxlength={150} required class="uppercase" />
						</div>
						<div class="grid gap-1.5">
							<Label for="cp-telp">No. Telp *</Label>
							<Input id="cp-telp" name="phone" value={r?.phone ?? ''} maxlength={25} required />
						</div>
						<div class="grid gap-1.5">
							<Label for="cp-jabatan">Jabatan</Label>
							<Input id="cp-jabatan" name="jabatan" value={r?.jabatan ?? ''} maxlength={50} class="uppercase" />
						</div>
						<div class="grid gap-1.5">
							<Label for="cp-email">Email</Label>
							<Input id="cp-email" name="email" type="email" value={r?.email ?? ''} maxlength={150} />
						</div>
					{:else if mode.kind === 'limit'}
						<div class="grid gap-1.5">
							<Label for="kl-amount">Kredit Limit *</Label>
							<MaskedNumberInput id="kl-amount" name="kreditLimit" bind:value={limitValue} decimals={0} maxIntegerDigits={15} class="text-right" />
						</div>
					{:else if mode.kind === 'log'}
						<div class="grid gap-1.5">
							<Label for="log-text">Log Customer *</Label>
							<Textarea id="log-text" name="keterangan" value={mode.row?.keterangan ?? ''} maxlength={2000} rows={5} required />
						</div>
					{:else}
						<div class="grid gap-1.5">
							<Label for="sm-pick">Salesman *</Label>
							<input type="hidden" name="salesmanId" value={salesmanId} />
							<Select.Root type="single" value={salesmanId} onValueChange={(x) => (salesmanId = x)}>
								<Select.Trigger id="sm-pick" class="w-full">{salesmen.find((o) => o.value === salesmanId)?.label ?? 'Pilih salesman…'}</Select.Trigger>
								<Select.Content>
									{#each salesmen as o (o.value)}
										<Select.Item value={o.value} label={o.label} />
									{/each}
								</Select.Content>
							</Select.Root>
							<p class="text-xs text-muted-foreground">
								Sekarang: {detail.namaSalesman || 'belum ada salesman'}. Daftar: salesman aktif yang tidak dipakai sebagai login, seperti COT.
							</p>
						</div>
					{/if}

					<Dialog.Footer>
						<Button type="button" variant="outline" onclick={() => (formOpen = false)} disabled={saving}>Batal</Button>
						<Button type="submit" disabled={saving || (mode.kind === 'salesman' && !salesmanId)}>
							{#if saving}<LoaderCircle class="animate-spin" />{/if}
							Simpan
						</Button>
					</Dialog.Footer>
				</form>
			{/key}
		{/if}
	</Dialog.Content>
</Dialog.Root>

<form
	bind:this={confirmForm}
	method="POST"
	action={`?/${confirm?.action ?? 'kontakOff'}`}
	class="hidden"
	use:enhance={() => {
		confirmLoading = true;
		return async ({ result }) => {
			confirmLoading = false;
			confirmOpen = false;
			if (result.type === 'success') {
				toast.success(confirm?.action === 'logDelete' ? 'Log dihapus.' : 'Kontak person dinonaktifkan.');
				await invalidateAll();
			} else if (result.type === 'failure') {
				toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
			}
		};
	}}
>
	<input type="hidden" name="customerId" value={detail.customerId} />
	<input type="hidden" name="lineId" value={confirm?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={confirm?.title ?? ''}
	description={confirm?.text ?? ''}
	confirmLabel={confirm?.label ?? 'Ya'}
	cancelLabel="Batal"
	loading={confirmLoading}
	onConfirm={() => confirmForm?.requestSubmit()}
/>

<PrintPreviewDialog bind:src={printSrc} title={`Kontak Person ${detail.customerName}`} />
