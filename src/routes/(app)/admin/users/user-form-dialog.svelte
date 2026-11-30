<script lang="ts">
	import { deserialize, enhance } from '$app/forms';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import { invalidateAll } from '$app/navigation';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Switch } from '$lib/components/ui/switch';
	import * as Select from '$lib/components/ui/select';
	import { toast } from '$lib/components/ui/sonner';
	import { reportFormError } from '$lib/form-errors';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { User } from '$lib/types';

	let {
		open = $bindable(false),
		user = null,
		divisionOptions,
		onCreated
	}: {
		open?: boolean;
		user?: User | null;
		divisionOptions: { value: string; label: string; menuCount?: number }[];
		onCreated?: (id: string) => void;
	} = $props();

	/**
	 * Moving a user to another Divisi leaves their access as it was; right after the save this
	 * asks whether to replace it with the new Divisi's default access. Captured at save time —
	 * `user` is reloaded underneath by then.
	 */
	let applyAsk = $state<{ userId: string; userName: string; divisionName: string; menuCount: number } | null>(null);
	let applyOpen = $state(false);
	let applyLoading = $state(false);

	async function applyDivisionAccess() {
		if (!applyAsk) return;
		applyLoading = true;
		try {
			const res = await fetch(`/admin/users/${encodeURIComponent(applyAsk.userId)}?/applyDivisionTemplate`, {
				method: 'POST',
				body: new FormData(),
				headers: { 'x-sveltekit-action': 'true' }
			});
			const result = deserialize(await res.text());
			if (result.type !== 'success') throw new Error();
			applyOpen = false;
			toast.success(`Akses ${applyAsk.userName} diganti dengan akses default divisi ${applyAsk.divisionName}.`);
			await invalidateAll();
		} catch {
			toast.error('Gagal menerapkan akses default divisi.');
		} finally {
			applyLoading = false;
		}
	}

	let loading = $state(false);
	let active = $state(true);
	let isAdmin = $state(false);
	let seeAllSalesmen = $state(false);
	let divisionId = $state('');
	let username = $state('');
	let name = $state('');
	let password = $state('');

	// This component stays mounted between openings, so every field is reset here rather
	// than relying on the dialog's markup being torn down. Password starts empty even when
	// editing — blank means "leave it alone".
	$effect(() => {
		if (open) {
			active = (user?.status ?? 'active') === 'active';
			isAdmin = user?.isAdmin ?? false;
			seeAllSalesmen = user?.seeAllSalesmen ?? false;
			divisionId = user?.divisionId ?? '';
			username = user?.username ?? '';
			name = user?.name ?? '';
			password = '';
		}
	});

	let isEdit = $derived(!!user);
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{isEdit ? 'Edit User' : 'Tambah User'}</Dialog.Title>
			<Dialog.Description>
				{isEdit
					? 'Perbarui data user. Kosongkan password jika tidak ingin mengubahnya.'
					: 'Lengkapi data user baru. Akses Modul & Sub Modul diatur setelah user dibuat.'}
			</Dialog.Description>
		</Dialog.Header>

		<form
			method="POST"
			action={isEdit ? '?/update' : '?/create'}
			autocomplete="off"
			use:enterToNext
			use:enhance={({ formElement }) => {
				loading = true;
				// An admin already holds every menu, so there is no Divisi access to offer.
				const movedTo = isEdit && user && !isAdmin && divisionId && divisionId !== (user.divisionId ?? '')
					? divisionOptions.find((d) => d.value === divisionId)
					: undefined;
				const ask = movedTo && user
					? { userId: user.id, userName: user.name, divisionName: movedTo.label, menuCount: movedTo.menuCount ?? 0 }
					: null;
				return async ({ result, update }) => {
					loading = false;
					if (result.type === 'success') {
						toast.success(isEdit ? 'User berhasil diperbarui.' : 'User berhasil ditambahkan.');
						open = false;
						if (!isEdit && result.data?.id) onCreated?.(String(result.data.id));
						if (ask) {
							applyAsk = ask;
							applyOpen = true;
						}
						await invalidateAll();
					} else if (result.type === 'failure') {
						reportFormError(formElement, result.data);
					}
					await update({ reset: false });
				};
			}}
			class="grid gap-4"
		>
			<div class="grid gap-1.5">
				<Label for="username">Username</Label>
				<Input
					id="username"
					name="username"
					bind:value={username}
					disabled={isEdit}
					required
					autocomplete="off"
				/>
			</div>

			<div class="grid gap-1.5">
				<Label for="name">Nama Lengkap</Label>
				<Input id="name" name="name" bind:value={name} required autocomplete="off" />
			</div>

			<div class="grid gap-1.5">
				<Label for="divisionId">Divisi</Label>
				<Select.Root type="single" name="divisionId" bind:value={divisionId}>
					<Select.Trigger id="divisionId">
						{divisionOptions.find((d) => d.value === divisionId)?.label ?? 'Tanpa Divisi'}
					</Select.Trigger>
					<Select.Content>
						<Select.Item value="" label="Tanpa Divisi" />
						{#each divisionOptions as opt (opt.value)}
							<Select.Item value={opt.value} label={opt.label} />
						{/each}
					</Select.Content>
				</Select.Root>
				<!-- An admin's access doesn't come from the Divisi, so neither hint applies. -->
				{#if !isAdmin && !isEdit && divisionId}
					<p class="text-xs text-muted-foreground">Akses Modul & Sub Modul diisi otomatis dari akses default divisi ini.</p>
				{:else if !isAdmin && isEdit && divisionId && divisionId !== (user?.divisionId ?? '')}
					<p class="text-xs text-muted-foreground">
						Setelah disimpan, Anda akan ditanya apakah akses user diganti dengan akses default divisi ini.
					</p>
				{/if}
			</div>

			<div class="grid gap-1.5">
				<Label for="password">Password {isEdit ? '(kosongkan jika tidak berubah)' : ''}</Label>
				<!-- `new-password` is what stops the browser's password manager filling this
				     admin form with the signed-in user's own saved credentials — and because
				     it fills username and password as a pair, it settles the username too. -->
				<Input
					id="password"
					name="password"
					type="password"
					bind:value={password}
					required={!isEdit}
					autocomplete="new-password"
				/>
				<p class="text-xs text-muted-foreground">Minimal 5 karakter, mengandung huruf dan angka.</p>
			</div>

			<div class="flex items-center justify-between rounded-md border px-3 py-2.5">
				<div class="flex flex-col">
					<Label for="status">Status</Label>
					<span class="text-xs text-muted-foreground">{active ? 'Active' : 'Inactive'}</span>
				</div>
				<Switch id="status" checked={active} onCheckedChange={(v) => (active = v)} />
			</div>
			<input type="hidden" name="status" value={active ? 'active' : 'inactive'} />

			<div class="flex items-center justify-between rounded-md border px-3 py-2.5">
				<div class="flex flex-col">
					<Label for="isAdmin">Administrator</Label>
					<span class="text-xs text-muted-foreground">
						{isAdmin ? 'Bisa akses semua menu — akses menu tidak perlu diatur' : 'User biasa'}
					</span>
				</div>
				<Switch id="isAdmin" checked={isAdmin} onCheckedChange={(v) => (isAdmin = v)} />
			</div>
			<input type="hidden" name="isAdmin" value={isAdmin ? 'true' : 'false'} />

			{#if !isAdmin}
				<div class="flex items-center justify-between rounded-md border px-3 py-2.5">
					<div class="flex flex-col">
						<Label for="seeAllSalesmen">Lihat semua salesman</Label>
						<span class="text-xs text-muted-foreground">
							{seeAllSalesmen ? 'Laporan sales menampilkan semua salesman' : 'Laporan sales hanya salesman miliknya + bawahannya'}
						</span>
					</div>
					<Switch id="seeAllSalesmen" checked={seeAllSalesmen} onCheckedChange={(v) => (seeAllSalesmen = v)} />
				</div>
			{/if}
			<input type="hidden" name="seeAllSalesmen" value={seeAllSalesmen ? 'true' : 'false'} />

			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={loading}>
					Cancel
				</Button>
				<Button type="submit" disabled={loading}>
					{#if loading}
						<LoaderCircle class="animate-spin" />
					{/if}
					Save
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<ConfirmDialog
	bind:open={applyOpen}
	title="Terapkan akses default divisi?"
	description={applyAsk
		? applyAsk.menuCount === 0
			? `Akses default divisi "${applyAsk.divisionName}" masih kosong — kalau diterapkan, semua akses Modul & Sub Modul ${applyAsk.userName} dicabut. Pilih "Nanti saja" untuk membiarkan akses sekarang.`
			: `${applyAsk.userName} pindah ke divisi "${applyAsk.divisionName}". Ganti aksesnya dengan akses default divisi ini (${applyAsk.menuCount} sub modul)? Centang yang diatur manual akan hilang. Pilih "Nanti saja" untuk membiarkan akses sekarang.`
		: ''}
	confirmLabel="Terapkan"
	cancelLabel="Nanti saja"
	loading={applyLoading}
	onConfirm={applyDivisionAccess}
/>
