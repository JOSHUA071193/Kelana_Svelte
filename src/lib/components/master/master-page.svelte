<script lang="ts">
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import MemberPanel from '$lib/components/shared/member-panel.svelte';
	import MasterGrid from './master-grid.svelte';
	import type { MasterRow, MasterTabMeta } from '$lib/master/types';
	import type { PaginatedResult } from '$lib/types';
	import type { MemberInfo } from '$lib/types/member';
	import type { Snippet } from 'svelte';

	/**
	 * Generic simple-master page — see $lib/server/master/defs.ts. Like the old pages: the MEMBER
	 * strip on top, then every table of the page at once, side by side or stacked.
	 */
	let {
		data,
		children
	}: {
		data: {
			title: string;
			layout: 'columns' | 'rows';
			grids: { tab: MasterTabMeta; prefix: string; result: PaginatedResult<MasterRow> }[];
			memberId: number;
			member: MemberInfo | null;
		};
		/** Extra sections below the grids (e.g. Tipe Harga's Daftar Prinsipal). */
		children?: Snippet;
	} = $props();
</script>

<svelte:head>
	<title>{data.title} — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title={data.title} />

{#if data.memberId === 0 && data.member === null && data.grids.length > 0}
	<div class="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
		Akun Anda belum terhubung ke Member mana pun (<code>aspnet_Users.MemberID</code> kosong), jadi tidak ada data
		yang tampil. Hubungi Administrator.
	</div>
{/if}

<MemberPanel member={data.member} />

<div class={['mt-4 grid gap-6', data.layout === 'columns' && data.grids.length > 1 ? 'xl:grid-cols-2' : '']}>
	{#each data.grids as g (g.tab.id)}
		<MasterGrid tab={g.tab} prefix={g.prefix} result={g.result} />
	{/each}
</div>

{@render children?.()}
