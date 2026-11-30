<script lang="ts">
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';

	interface Crumb {
		label: string;
		href?: string;
	}

	let { items }: { items: Crumb[] } = $props();
</script>

<nav aria-label="Breadcrumb" class="flex items-center text-sm text-muted-foreground min-w-0">
	<ol class="flex flex-wrap items-center gap-1.5">
		{#each items as item, i (item.label + i)}
			<li class="flex items-center gap-1.5">
				{#if i > 0}
					<ChevronRightIcon class="size-3.5 shrink-0" />
				{/if}
				{#if item.href && i !== items.length - 1}
					<a href={item.href} class="hover:text-foreground transition-colors truncate max-w-[10rem] sm:max-w-none">
						{item.label}
					</a>
				{:else}
					<span class="text-foreground font-medium truncate max-w-[10rem] sm:max-w-none">{item.label}</span>
				{/if}
			</li>
		{/each}
	</ol>
</nav>
