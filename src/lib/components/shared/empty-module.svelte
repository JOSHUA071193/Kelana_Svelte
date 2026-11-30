<script lang="ts">
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import type { Component } from 'svelte';
	import Construction from '@lucide/svelte/icons/construction';

	let {
		title,
		description,
		plannedColumns = [],
		icon
	}: {
		title: string;
		description: string;
		plannedColumns?: string[];
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		icon?: Component<any>;
	} = $props();
</script>

<Card>
	<CardContent class="flex flex-col items-center gap-4 py-16 text-center">
		<div class="flex size-14 items-center justify-center rounded-full bg-muted">
			{#if icon}
				{@const Icon = icon}
				<Icon class="size-7 text-muted-foreground" />
			{:else}
				<Construction class="size-7 text-muted-foreground" />
			{/if}
		</div>
		<div class="max-w-md">
			<h2 class="text-lg font-semibold">{title}</h2>
			<p class="text-sm text-muted-foreground mt-1">{description}</p>
		</div>
		<Badge variant="warning">Modul dalam pengembangan</Badge>

		{#if plannedColumns.length}
			<div class="mt-4 w-full max-w-lg text-left">
				<p class="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
					Rencana kolom data
				</p>
				<div class="flex flex-wrap gap-1.5">
					{#each plannedColumns as col (col)}
						<Badge variant="outline">{col}</Badge>
					{/each}
				</div>
			</div>
		{/if}
	</CardContent>
</Card>
