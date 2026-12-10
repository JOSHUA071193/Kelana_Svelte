<script lang="ts">
	import { goto } from '$app/navigation';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import MenuAccessMatrix from '$lib/components/shared/menu-access-matrix.svelte';
	import DivisiFormDialog from '../divisi-form-dialog.svelte';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Building2 from '@lucide/svelte/icons/building-2';
	import Pencil from '@lucide/svelte/icons/pencil';

	/** Same shape as a user's page in Manajemen User: who it is and Edit on top, access below. */
	let { data } = $props();

	let activeCount = $derived(data.matrix.reduce((n, g) => n + g.menus.filter((m) => m.isActive).length, 0));

	let formOpen = $state(false);
</script>

<svelte:head>
	<title>{data.division.name} — Jaya Kelana ERP System</title>
</svelte:head>

<Button variant="ghost" size="sm" class="-ml-2 mb-2" onclick={() => goto('/admin/divisi')}>
	<ArrowLeft />
	Divisi
</Button>

<Card class="mb-4">
	<CardContent class="flex flex-wrap items-center gap-3 py-4">
		<div class="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
			<Building2 class="size-5" />
		</div>
		<div class="min-w-0 flex-1">
			<p class="truncate font-semibold">{data.division.name}</p>
			<p class="truncate text-sm text-muted-foreground">
				Kode {data.division.code} &middot; {activeCount} sub modul di akses default
			</p>
		</div>
		<Badge variant={data.division.status === 'active' ? 'success' : 'secondary'}>
			{data.division.status === 'active' ? 'Active' : 'Inactive'}
		</Badge>
		<Button variant="outline" size="sm" onclick={() => (formOpen = true)}>
			<Pencil />
			Edit Divisi
		</Button>
	</CardContent>
</Card>

<MenuAccessMatrix
	matrix={data.matrix}
	title="Akses Modul & Sub Modul"
	description="Akses default divisi ini. User baru di divisi ini otomatis mendapat akses yang dicentang; user yang dipindah ke divisi ini ditawari menerapkannya. Aksesnya tetap bisa diatur per user di Manajemen User. Mengubah centang di sini tidak mengubah user yang sudah ada."
/>

<DivisiFormDialog bind:open={formOpen} division={data.division} />
