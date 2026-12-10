<script lang="ts">
	import { enhance } from '$app/forms';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import { invalidateAll } from '$app/navigation';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import UserAvatar from '$lib/components/shared/user-avatar.svelte';
	import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Badge } from '$lib/components/ui/badge';
	import { toast } from '$lib/components/ui/sonner';
	import { reportFormError } from '$lib/form-errors';
	import Camera from '@lucide/svelte/icons/camera';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { formatDate, formatTime } from '$lib/format';

	let { data } = $props();

	let name = $state(data.user.name);
	// What the preview shows: either the saved photo's `/avatar/<id>` URL or a freshly
	// picked (already downscaled) data URL. `avatarAction` is what the server acts on.
	let avatarUrl = $state(data.user.avatarUrl ?? '');
	let avatarAction = $state<'keep' | 'set' | 'clear'>('keep');
	let avatarData = $state('');
	let fileInput: HTMLInputElement | undefined = $state();
	let profileLoading = $state(false);

	let currentPassword = $state('');
	let newPassword = $state('');
	let confirmPassword = $state('');
	let passwordLoading = $state(false);

	// An avatar is never shown larger than 64px, so anything past this is wasted bytes in
	// the database and on every request that reads the user row.
	const AVATAR_MAX_PX = 256;

	/** Square-crops to the centre and re-encodes as JPEG — a 2 MB photo lands around 20 KB. */
	async function downscale(file: File): Promise<string> {
		const bitmap = await createImageBitmap(file);
		const side = Math.min(bitmap.width, bitmap.height);
		const size = Math.min(side, AVATAR_MAX_PX);
		const canvas = document.createElement('canvas');
		canvas.width = size;
		canvas.height = size;
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('Canvas tidak tersedia.');
		ctx.drawImage(
			bitmap,
			(bitmap.width - side) / 2,
			(bitmap.height - side) / 2,
			side,
			side,
			0,
			0,
			size,
			size
		);
		bitmap.close();
		return canvas.toDataURL('image/jpeg', 0.85);
	}

	async function onFileChange(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		if (!file.type.startsWith('image/')) {
			toast.error('File harus berupa gambar.');
			return;
		}
		if (file.size > 8 * 1024 * 1024) {
			toast.error('Ukuran gambar maksimal 8MB.');
			return;
		}
		try {
			avatarData = await downscale(file);
			avatarUrl = avatarData;
			avatarAction = 'set';
		} catch {
			toast.error('Gambar tidak bisa diproses.');
		}
	}

	function removePhoto() {
		avatarUrl = '';
		avatarData = '';
		avatarAction = 'clear';
		if (fileInput) fileInput.value = '';
	}
</script>

<svelte:head>
	<title>Profil Saya — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Profil Saya" />

<div class="grid max-w-2xl gap-4">
	<Card>
		<CardHeader>
			<CardTitle class="text-base">Informasi Profil</CardTitle>
			<CardDescription>Nama dan foto profil yang tampil di seluruh aplikasi.</CardDescription>
		</CardHeader>
		<CardContent>
			<form
				method="POST"
				action="?/updateProfile"
				use:enterToNext
				use:enhance={({ formElement }) => {
					profileLoading = true;
					return async ({ result, update }) => {
						profileLoading = false;
						if (result.type === 'success') {
							toast.success('Profil berhasil diperbarui.');
							await invalidateAll();
							// Drop the inline data URL now that the photo is stored — the preview
							// switches to the cacheable /avatar/<id> URL the reload just returned.
							avatarAction = 'keep';
							avatarData = '';
							avatarUrl = data.user.avatarUrl ?? '';
						} else if (result.type === 'failure') {
							reportFormError(formElement, result.data);
						}
						await update({ reset: false });
					};
				}}
				class="grid gap-4"
			>
				<div class="flex items-center gap-4">
					<UserAvatar {name} avatarColor={data.user.avatarColor} {avatarUrl} class="size-16 text-lg" />
					<div class="flex flex-col gap-2">
						<div class="flex items-center gap-2">
							<Button type="button" variant="outline" size="sm" onclick={() => fileInput?.click()}>
								<Camera />
								Ganti Foto
							</Button>
							{#if avatarUrl}
								<Button type="button" variant="ghost" size="sm" onclick={removePhoto}>
									<Trash2 />
									Hapus
								</Button>
							{/if}
						</div>
						<p class="text-xs text-muted-foreground">JPG/PNG, maksimal 2MB.</p>
					</div>
					<input
						bind:this={fileInput}
						type="file"
						accept="image/*"
						class="hidden"
						onchange={onFileChange}
					/>
				</div>
				<input type="hidden" name="avatarAction" value={avatarAction} />
				<input type="hidden" name="avatarData" value={avatarAction === 'set' ? avatarData : ''} />

				<div class="grid gap-1.5">
					<Label for="name">Nama Lengkap</Label>
					<Input id="name" name="name" bind:value={name} required />
				</div>

				<div>
					<Button type="submit" disabled={profileLoading}>
						{#if profileLoading}
							<LoaderCircle class="animate-spin" />
						{/if}
						Simpan Profil
					</Button>
				</div>
			</form>
		</CardContent>
	</Card>

	<Card>
		<CardHeader>
			<CardTitle class="text-base">Ganti Password</CardTitle>
			<CardDescription>Masukkan password saat ini untuk mengatur password baru.</CardDescription>
		</CardHeader>
		<CardContent>
			<form
				method="POST"
				action="?/changePassword"
				use:enterToNext
				use:enhance={({ formElement }) => {
					passwordLoading = true;
					return async ({ result, update }) => {
						// A successful change comes back as a redirect to /login, not
						// `success` — the whole point is to sign this browser out too. The
						// login page shows its own confirmation once it lands there.
						if (result.type === 'failure') {
							passwordLoading = false;
							reportFormError(formElement, result.data);
						}
						await update({ reset: false });
					};
				}}
				class="grid gap-4"
			>
				<div class="grid gap-1.5">
					<Label for="currentPassword">Password Saat Ini</Label>
					<Input
						id="currentPassword"
						name="currentPassword"
						type="password"
						autocomplete="current-password"
						bind:value={currentPassword}
						required
					/>
				</div>

				<div class="grid gap-1.5">
					<Label for="newPassword">Password Baru</Label>
					<Input
						id="newPassword"
						name="newPassword"
						type="password"
						autocomplete="new-password"
						bind:value={newPassword}
						required
					/>
					<p class="text-xs text-muted-foreground">Minimal 5 karakter, mengandung huruf dan angka.</p>
				</div>

				<div class="grid gap-1.5">
					<Label for="confirmPassword">Konfirmasi Password Baru</Label>
					<Input
						id="confirmPassword"
						name="confirmPassword"
						type="password"
						autocomplete="new-password"
						bind:value={confirmPassword}
						required
					/>
				</div>

				<div>
					<Button type="submit" disabled={passwordLoading}>
						{#if passwordLoading}
							<LoaderCircle class="animate-spin" />
						{/if}
						Ganti Password
					</Button>
				</div>
			</form>
		</CardContent>
	</Card>

	<Card>
		<CardHeader>
			<CardTitle class="text-base">Riwayat Login</CardTitle>
			<CardDescription>
				10 login terakhir ke akun ini — cek berkala, terutama kalau ada perangkat atau lokasi
				yang tidak Anda kenali.
			</CardDescription>
		</CardHeader>
		<CardContent>
			{#if data.loginHistory.length === 0}
				<p class="text-sm text-muted-foreground">Belum ada riwayat login tercatat.</p>
			{:else}
				<ul class="grid gap-2">
					{#each data.loginHistory as entry, i (entry.loginAt + i)}
						<li class="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
							<div class="flex flex-col">
								<span class="font-medium">
									{formatDate(entry.loginAt)} · {formatTime(entry.loginAt)}
								</span>
								<span class="text-xs text-muted-foreground">
									{entry.device}{entry.ipAddress ? ` · ${entry.ipAddress}` : ''}
								</span>
							</div>
							{#if i === 0}
								<Badge variant="outline">Sesi ini</Badge>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</CardContent>
	</Card>
</div>
