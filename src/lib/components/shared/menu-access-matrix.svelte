<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { toast } from '$lib/components/ui/sonner';
	import { cn } from '$lib/utils';
	import { MENU_GROUP_LABEL, MENU_GROUP_ORDER, type MenuGroupLevel } from '$lib/types';
	import SearchIcon from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';

	/**
	 * The Modul & Sub Modul checkbox editor — used for one user's access (Manajemen User) and
	 * for a Divisi's default template. Each tick posts straight to the current page's
	 * `?/toggleMenu` (menuKey, isActive) or `?/toggleAllMenus` (moduleKey, isActive) action,
	 * so both pages just provide those two actions.
	 */
	type MatrixMenu = { key: string; label: string; level: MenuGroupLevel; isActive: boolean };
	type MatrixGroup = { key: string; label: string; moduleEnabled: boolean; menus: MatrixMenu[] };

	let {
		matrix,
		title = 'Akses Modul & Sub Modul',
		description,
		actions
	}: {
		matrix: MatrixGroup[];
		title?: string;
		description: string;
		/** Extra buttons shown beside the search box. */
		actions?: Snippet;
	} = $props();

	let pendingKeys = $state(new Set<string>());

	async function toggleMenu(menuKey: string, nextActive: boolean) {
		pendingKeys.add(menuKey);
		pendingKeys = new Set(pendingKeys);

		const form = new FormData();
		form.set('menuKey', menuKey);
		form.set('isActive', String(nextActive));

		const res = await fetch('?/toggleMenu', { method: 'POST', body: form });
		pendingKeys.delete(menuKey);
		pendingKeys = new Set(pendingKeys);

		if (res.ok) {
			await invalidateAll();
		} else {
			toast.error('Gagal menyimpan perubahan sub modul.');
		}
	}

	async function toggleAllMenus(moduleKey: string, nextActive: boolean) {
		const pendingKey = `all:${moduleKey}`;
		pendingKeys.add(pendingKey);
		pendingKeys = new Set(pendingKeys);

		const form = new FormData();
		form.set('moduleKey', moduleKey);
		form.set('isActive', String(nextActive));

		const res = await fetch('?/toggleAllMenus', { method: 'POST', body: form });
		pendingKeys.delete(pendingKey);
		pendingKeys = new Set(pendingKeys);

		if (res.ok) {
			await invalidateAll();
			toast.success(nextActive ? 'Semua sub modul diaktifkan.' : 'Semua sub modul dinonaktifkan.');
		} else {
			toast.error('Gagal menyimpan perubahan sub modul.');
		}
	}

	const byName = (a: MatrixMenu, b: MatrixMenu) => a.label.localeCompare(b.label, 'id', { sensitivity: 'base' });

	/**
	 * Ungrouped first, then Master / Transaksi / Report as in the sidebar; within each, A–Z by
	 * name rather than the sidebar's order — here people look a Sub Modul up by name.
	 */
	function groupByLevel(menus: MatrixMenu[]): { level: MenuGroupLevel; label: string; items: MatrixMenu[] }[] {
		const groups: { level: MenuGroupLevel; label: string; items: MatrixMenu[] }[] = [];
		const ungrouped = menus.filter((m) => m.level === 0).sort(byName);
		if (ungrouped.length > 0) groups.push({ level: 0, label: '', items: ungrouped });
		for (const level of MENU_GROUP_ORDER) {
			const items = menus.filter((m) => m.level === level).sort(byName);
			if (items.length > 0) groups.push({ level, label: MENU_GROUP_LABEL[level], items });
		}
		return groups;
	}

	/**
	 * One Modul at a time instead of one long accordion, so the page stays about one screen tall
	 * however many menus there are: a row of Modul chips picks which Modul's Sub Modul fill the
	 * card below. Search runs across every Modul — the chips keep only the ones with a match,
	 * and the card shows only the matching rows.
	 */
	let search = $state('');
	let filteredMatrix = $derived.by(() => {
		const q = search.trim().toLowerCase();
		if (!q) return matrix;
		return matrix
			.map((group) => ({ ...group, menus: group.menus.filter((m) => m.label.toLowerCase().includes(q)) }))
			.filter((group) => group.menus.length > 0);
	});

	// Opens on the first Modul that already has something on, else the first one.
	// svelte-ignore state_referenced_locally
	let selectedKey = $state(matrix.find((g) => g.moduleEnabled)?.key ?? matrix[0]?.key ?? '');
	// A search that hides the chosen Modul shows the first one that still matches.
	let shownKey = $derived(
		filteredMatrix.some((g) => g.key === selectedKey) ? selectedKey : (filteredMatrix[0]?.key ?? '')
	);
	let shown = $derived(filteredMatrix.find((g) => g.key === shownKey));
	/** Counts always over the whole Modul, not just the rows a search leaves. */
	let shownAll = $derived(matrix.find((g) => g.key === shownKey));

	function counts(key: string) {
		const group = matrix.find((g) => g.key === key);
		const total = group?.menus.length ?? 0;
		const active = group?.menus.filter((m) => m.isActive).length ?? 0;
		return { active, total, state: active === 0 ? 'none' : active === total ? 'all' : 'some' } as const;
	}

	/** "Semua" is the Modul switch too — a Modul counts as on while any of its Sub Modul is. */
	function toggleShownModule() {
		if (!shownAll) return;
		void toggleAllMenus(shownAll.key, counts(shownAll.key).state !== 'all');
	}

	const STATE_DOT = { all: 'bg-success', some: 'bg-warning', none: 'bg-muted-foreground/40' } as const;
</script>

<div class="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
	<div>
		<h2 class="text-base font-semibold">{title}</h2>
		<p class="text-sm text-muted-foreground">{description}</p>
	</div>
	<div class="flex flex-col gap-2 sm:flex-row sm:items-center">
		{@render actions?.()}
		<div class="relative w-full sm:w-64">
			<SearchIcon class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
			<Input bind:value={search} placeholder="Cari sub modul..." class="pr-8 pl-8" />
			{#if search}
				<button
					type="button"
					class="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
					onclick={() => (search = '')}
					aria-label="Hapus pencarian"
				>
					<X class="size-4" />
				</button>
			{/if}
		</div>
	</div>
</div>

{#if filteredMatrix.length === 0}
	<Card>
		<CardContent class="p-8 text-center text-sm text-muted-foreground">
			{search.trim() ? 'Tidak ada sub modul yang cocok dengan pencarian.' : 'Belum ada Modul aktif.'}
		</CardContent>
	</Card>
{:else}
	<div class="flex flex-col gap-3">
		<!-- Modul chips, sticky while the Sub Modul scroll: one sideways-scrolling row on a phone,
		     wrapped onto as many rows as it takes on md+ so every Modul is in view. -->
		<nav aria-label="Modul" class="sticky top-0 z-10 -mx-4 bg-background px-4 py-1 md:-mx-6 md:px-6">
			<div class="flex gap-2 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible">
				{#each filteredMatrix as group (group.key)}
					{@const c = counts(group.key)}
					{@const matches = search.trim() ? group.menus.length : null}
					<button
						type="button"
						onclick={() => (selectedKey = group.key)}
						aria-current={group.key === shownKey ? 'true' : undefined}
						class={cn(
							'flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap transition-colors',
							group.key === shownKey ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'
						)}
					>
						<span class={cn('size-2 shrink-0 rounded-full', STATE_DOT[c.state])} aria-hidden="true"></span>
						<span class="font-medium">{group.label}</span>
						<span
							class={cn(
								'text-xs tabular-nums',
								group.key === shownKey ? 'opacity-80' : 'text-muted-foreground'
							)}
						>
							{matches !== null ? `${matches} cocok` : `${c.active}/${c.total}`}
						</span>
					</button>
				{/each}
			</div>
		</nav>

		{#if shown && shownAll}
			{@const c = counts(shownAll.key)}
			<Card class="min-w-0 py-0">
				<CardContent class="p-0">
					<div class="flex items-center gap-3 border-b px-4 py-3">
						<div class="min-w-0 flex-1">
							<p class="truncate font-semibold">{shownAll.label}</p>
							<p class="text-xs text-muted-foreground">
								{c.active} dari {c.total} sub modul aktif
							</p>
						</div>
						<label
							class="flex shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
						>
							<Checkbox
								checked={c.state === 'all'}
								indeterminate={c.state === 'some'}
								disabled={c.total === 0 || pendingKeys.has(`all:${shownAll.key}`)}
								onCheckedChange={toggleShownModule}
							/>
							Semua
						</label>
					</div>

					<div class="flex flex-col gap-4 p-2 sm:p-3">
						{#each groupByLevel(shown.menus) as section (section.level)}
							<section>
								{#if section.label}
									<p class="px-2 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
										{section.label}
									</p>
								{/if}
								<div class="grid grid-cols-1 gap-0.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
									{#each section.items as menu (menu.key)}
										<!-- The whole row is the hit area, so it is easy to tap on a phone. -->
										<label
											class={cn(
												'flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted',
												pendingKeys.has(menu.key) && 'opacity-60'
											)}
										>
											<Checkbox
												checked={menu.isActive}
												disabled={pendingKeys.has(menu.key)}
												onCheckedChange={(checked) => toggleMenu(menu.key, checked === true)}
											/>
											<span class={cn('min-w-0', !menu.isActive && 'text-muted-foreground')}>{menu.label}</span>
										</label>
									{/each}
								</div>
							</section>
						{/each}
					</div>
				</CardContent>
			</Card>
		{/if}
	</div>
{/if}
