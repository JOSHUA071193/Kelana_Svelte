<script lang="ts">
	import { deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import MasterPage from '$lib/components/master/master-page.svelte';
	import MaskedNumberInput from '$lib/components/shared/masked-number-input.svelte';
	import * as ContextMenu from '$lib/components/ui/context-menu';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { toast } from '$lib/components/ui/sonner';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import BadgeDollarSign from '@lucide/svelte/icons/badge-dollar-sign';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { formatNumber } from '$lib/format';
	import type { HargaBarang, PrinsipalHarga } from '$lib/types/harga-tipe';

	let { data } = $props();

	/**
	 * DAFTAR PRINSIPAL (mTipeHarga2) follows the chosen Tipe Harga, like the old grid filtered by the
	 * selected TIPE HARGA JUAL row.
	 */
	let tipe = $state('');
	$effect(() => {
		if (!data.tipeHarga.some((t) => t.value === tipe)) tipe = data.tipeHarga[0]?.value ?? '';
	});
	const tipeName = (v: string) => data.tipeHarga.find((t) => t.value === v)?.label ?? v;
	let picked = $state<string | null>(null);

	/* --- Edit Harga Barang (Entry_MasterListHarga) -------------------------------------------- */
	let hargaOpen = $state(false);
	let loading = $state(false);
	let target = $state<PrinsipalHarga | null>(null);
	let rows = $state<HargaBarang[]>([]);
	let search = $state('');
	const shown = $derived.by(() => {
		const q = search.trim().toLowerCase();
		return q ? rows.filter((r) => [r.produkId, r.namaProduk, r.satKecil].some((v) => v.toLowerCase().includes(q))) : rows;
	});
	const pricedCount = $derived(rows.filter((r) => r.hargaKecil > 0).length);

	async function loadHarga(p: PrinsipalHarga, notifyAdded = false) {
		loading = true;
		const body = new FormData();
		body.set('prinsipalId', p.prinsipalId);
		body.set('tipeHarga', tipe);
		try {
			const res = await fetch('?/hargaOpen', { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
			const result = deserialize(await res.text());
			if (result.type === 'success') {
				const r = result.data as { added?: number; rows?: HargaBarang[] };
				rows = r.rows ?? [];
				if (notifyAdded && r.added) toast.info(`${formatNumber(r.added)} barang baru ditambahkan dengan harga 0.`);
			} else {
				toast.error(result.type === 'failure' ? ((result.data?.error as string) ?? 'Gagal memuat.') : 'Gagal memuat harga barang.');
				rows = [];
			}
		} catch {
			toast.error('Gagal memuat harga barang.');
			rows = [];
		} finally {
			loading = false;
		}
	}

	function openHarga(p: PrinsipalHarga) {
		picked = p.prinsipalId;
		target = p;
		search = '';
		rows = [];
		hargaOpen = true;
		loadHarga(p, true);
	}

	/* --- Edit one price ------------------------------------------------------------------------ */
	let editOpen = $state(false);
	let editing = $state<HargaBarang | null>(null);
	let saving = $state(false);
	let amount = $state<number | null>(0);
	let pickedRow = $state<string | null>(null);
	function openEdit(r: HargaBarang) {
		pickedRow = r.id;
		editing = r;
		amount = r.hargaKecil;
		editOpen = true;
	}
</script>

<MasterPage {data}>
	<section class="mt-6 min-w-0 max-w-4xl">
		<div class="mb-2 flex flex-wrap items-center gap-3">
			<h2 class="text-sm font-semibold tracking-wide uppercase">
				Daftar Prinsipal <span class="text-muted-foreground">({formatNumber(data.prinsipal.length)})</span>
			</h2>
			<div class="flex flex-wrap gap-1.5">
				{#each data.tipeHarga as t (t.value)}
					<Button size="sm" variant={tipe === t.value ? 'default' : 'outline'} onclick={() => (tipe = t.value)}>{t.value} — {t.label}</Button>
				{/each}
			</div>
		</div>
		<div class="overflow-auto rounded-md border">
			<table class="w-full text-sm">
				<thead class="bg-background">
					<tr class="border-b text-left text-muted-foreground">
						<th class="px-3 py-2 font-medium">Prinsipal#</th>
						<th class="px-3 py-2 font-medium">Nama Prinsipal</th>
						<th class="px-3 py-2 font-medium">Tipe Harga</th>
						<th class="px-3 py-2 text-right font-medium">Barang Berharga</th>
					</tr>
				</thead>
				<tbody>
					{#each data.prinsipal as p (p.prinsipalId)}
						<ContextMenu.Root>
							<ContextMenu.Trigger>
								{#snippet child({ props })}
									<tr
										{...props}
										onclick={() => (picked = p.prinsipalId)}
										ondblclick={() => tipe && openHarga(p)}
										class={['cursor-default border-b last:border-0 hover:bg-muted/50', picked === p.prinsipalId && 'bg-muted font-medium']}
									>
										<td class="px-3 py-2">{p.prinsipalId}</td>
										<td class="px-3 py-2">{p.namaPrinsipal}</td>
										<td class="px-3 py-2">{tipe}</td>
										<td class="px-3 py-2 text-right tabular-nums">{formatNumber(p.berharga[tipe] ?? 0)} / {formatNumber(p.jumlahBarang)}</td>
									</tr>
								{/snippet}
							</ContextMenu.Trigger>
							<ContextMenu.Content>
								<ContextMenu.Item disabled={!tipe} onSelect={() => openHarga(p)}><BadgeDollarSign /> Edit Harga Barang</ContextMenu.Item>
							</ContextMenu.Content>
						</ContextMenu.Root>
					{:else}
						<tr><td colspan="4" class="px-3 py-6 text-center text-muted-foreground">Tidak ada prinsipal.</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="mt-2 text-xs text-muted-foreground">
			Pilih Tipe Harga di atas, lalu klik kanan prinsipal → <strong>Edit Harga Barang</strong> (atau klik dua kali).
			"Barang Berharga" = barang dengan Harga Kecil di atas 0 dari seluruh barang prinsipal.
		</p>
	</section>
</MasterPage>

<Dialog.Root bind:open={hargaOpen} onOpenChange={(o) => !o && invalidateAll()}>
	<Dialog.Content class="max-h-[90vh] grid-cols-1 sm:max-w-[min(1100px,95vw)]">
		<Dialog.Header class="pr-8">
			<Dialog.Title>
				Daftar Harga Barang
				<span class="font-normal text-muted-foreground">— {target?.namaPrinsipal} ({target?.prinsipalId}) · Tipe {tipe} {tipeName(tipe)}</span>
			</Dialog.Title>
			<Dialog.Description>{formatNumber(rows.length)} barang · {formatNumber(pricedCount)} sudah berharga. Klik kanan (atau klik dua kali) barang → Edit Harga Kecil.</Dialog.Description>
		</Dialog.Header>
		<div class="flex flex-wrap items-center gap-3">
			<Input bind:value={search} placeholder="Cari produk#, nama, satuan..." class="max-w-sm" />
			<span class="text-sm text-muted-foreground">{formatNumber(shown.length)} tampil</span>
		</div>
		<div class="max-h-[60vh] min-w-0 overflow-auto rounded-md border">
			{#if loading}
				<div class="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><LoaderCircle class="size-4 animate-spin" /> Memuat…</div>
			{:else}
				<table class="w-full text-sm">
					<thead class="sticky top-0 bg-background">
						<tr class="border-b text-left text-muted-foreground">
							<th class="px-3 py-2 font-medium">Produk#</th>
							<th class="px-3 py-2 font-medium">Nama Produk</th>
							<th class="px-3 py-2 font-medium">Satuan Kecil</th>
							<th class="px-3 py-2 text-right font-medium">Harga Kecil</th>
						</tr>
					</thead>
					<tbody>
						{#each shown as r (r.id)}
							<ContextMenu.Root>
								<ContextMenu.Trigger>
									{#snippet child({ props })}
										<tr
											{...props}
											onclick={() => (pickedRow = r.id)}
											ondblclick={() => openEdit(r)}
											class={['cursor-default border-b last:border-0 hover:bg-muted/50', pickedRow === r.id && 'bg-muted']}
										>
											<td class="px-3 py-1.5 font-medium">{r.produkId}</td>
											<td class="max-w-[420px] truncate px-3 py-1.5" title={r.namaProduk}>{r.namaProduk}</td>
											<td class="px-3 py-1.5">{r.satKecil}</td>
											<td class="px-3 py-1.5 text-right tabular-nums {r.hargaKecil > 0 ? '' : 'text-muted-foreground'}">{formatNumber(r.hargaKecil)}</td>
										</tr>
									{/snippet}
								</ContextMenu.Trigger>
								<ContextMenu.Content>
									<ContextMenu.Item onSelect={() => openEdit(r)}><Pencil /> Edit</ContextMenu.Item>
								</ContextMenu.Content>
							</ContextMenu.Root>
						{:else}
							<tr><td colspan="4" class="px-3 py-6 text-center text-muted-foreground">Tidak ada barang untuk prinsipal ini.</td></tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={editOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Edit Harga Barang</Dialog.Title>
			<Dialog.Description>
				{editing?.produkId} — {editing?.namaProduk}<br />
				Tipe {tipe} {tipeName(tipe)} · Satuan {editing?.satKecil}
			</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/hargaSave"
			class="grid gap-4"
			use:enhance={() => {
				saving = true;
				return async ({ result }) => {
					saving = false;
					if (result.type === 'success') {
						toast.success('Harga diperbarui.');
						editOpen = false;
						// Update the open list in place; the counts behind refresh when it closes.
						rows = rows.map((r) => (r.id === editing?.id ? { ...r, hargaKecil: Math.round((amount ?? 0) * 100) / 100 } : r));
					} else if (result.type === 'failure') {
						toast.error((result.data?.error as string) ?? 'Terjadi kesalahan.');
					}
				};
			}}
		>
			<input type="hidden" name="id" value={editing?.id ?? ''} />
			<input type="hidden" name="prinsipalId" value={target?.prinsipalId ?? ''} />
			<input type="hidden" name="tipeHarga" value={tipe} />
			<div class="grid gap-1.5">
				<Label for="th-harga">Harga Kecil *</Label>
				<MaskedNumberInput id="th-harga" name="hargaKecil" bind:value={amount} decimals={0} maxIntegerDigits={12} class="text-right" />
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (editOpen = false)} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>
					{#if saving}<LoaderCircle class="animate-spin" />{/if}
					Simpan
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
