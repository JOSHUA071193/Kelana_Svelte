<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { Card, CardContent } from '$lib/components/ui/card';
	import UserAvatar from '$lib/components/shared/user-avatar.svelte';
	import MenuAccessMatrix from '$lib/components/shared/menu-access-matrix.svelte';
	import ConfirmDialog from '$lib/components/shared/confirm-dialog.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import UserFormDialog from '../user-form-dialog.svelte';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Pencil from '@lucide/svelte/icons/pencil';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';

	let { data } = $props();

	let divisionName = $derived(data.divisionOptions.find((d) => d.value === data.user.divisionId)?.label);

	let formOpen = $state(false);

	/** Resets this user's access to their Divisi's template — e.g. after moving Divisi. */
	let templateOpen = $state(false);
	let templateLoading = $state(false);
	async function applyTemplate() {
		templateLoading = true;
		const res = await fetch('?/applyDivisionTemplate', { method: 'POST', body: new FormData() });
		templateLoading = false;
		if (res.ok) {
			templateOpen = false;
			await invalidateAll();
			toast.success('Akses diganti dengan akses default divisi.');
		} else {
			toast.error('Gagal menerapkan akses default divisi.');
		}
	}
</script>

<svelte:head>
	<title>{data.user.name} — Jaya Kelana ERP System</title>
</svelte:head>

<Button variant="ghost" size="sm" class="-ml-2 mb-2" onclick={() => goto('/admin/users')}>
	<ArrowLeft />
	Manajemen User
</Button>

<Card class="mb-4">
	<CardContent class="flex flex-wrap items-center gap-3 py-4">
		<UserAvatar
			name={data.user.name}
			avatarColor={data.user.avatarColor}
			avatarUrl={data.user.avatarUrl}
			class="size-10 text-sm"
		/>
		<div class="min-w-0 flex-1">
			<p class="truncate font-semibold">{data.user.name}</p>
			<p class="truncate text-sm text-muted-foreground">
				{data.user.username}
				{#if divisionName}
					&middot; {divisionName}
				{/if}
			</p>
		</div>
		<Badge variant={data.user.status === 'active' ? 'success' : 'secondary'}>
			{data.user.status === 'active' ? 'Active' : 'Inactive'}
		</Badge>
		{#if data.user.isAdmin}
			<Badge variant="outline">
				<ShieldCheck />
				Administrator
			</Badge>
		{/if}
		<Button variant="outline" size="sm" onclick={() => (formOpen = true)}>
			<Pencil />
			Edit Profil
		</Button>
	</CardContent>
</Card>

{#if data.user.isAdmin}
	<!-- An admin holds every active Sub Modul (see getUserPermissions), so there is nothing to tick. -->
	<Card>
		<CardContent class="flex items-start gap-3 py-4">
			<ShieldCheck class="mt-0.5 size-5 shrink-0 text-primary" />
			<div class="text-sm">
				<p class="font-medium">Akses semua menu</p>
				<p class="text-muted-foreground">
					User ini Administrator, jadi otomatis bisa membuka semua Modul & Sub Modul yang aktif — akses menu tidak
					perlu diatur. Matikan status Administrator lewat Edit Profil untuk mengatur aksesnya per Sub Modul.
				</p>
			</div>
		</CardContent>
	</Card>
{:else}
	<MenuAccessMatrix
		matrix={data.matrix}
		description="Awalnya mengikuti akses default divisi user. Pilih Modul, lalu centang Sub Modul yang boleh diakses user ini."
	>
		{#snippet actions()}
			{#if divisionName}
				<Button variant="outline" size="sm" class="h-9" onclick={() => (templateOpen = true)}>
					<RotateCcw />
					Terapkan akses default divisi
				</Button>
			{/if}
		{/snippet}
	</MenuAccessMatrix>
{/if}

<UserFormDialog bind:open={formOpen} user={data.user} divisionOptions={data.divisionOptions} />

<ConfirmDialog
	bind:open={templateOpen}
	title="Terapkan akses default divisi?"
	description={`Akses Modul & Sub Modul ${data.user.name} akan diganti persis dengan akses default divisi "${divisionName ?? ''}". Centang yang diatur manual untuk user ini akan hilang.`}
	confirmLabel="Terapkan"
	loading={templateLoading}
	onConfirm={applyTemplate}
/>
