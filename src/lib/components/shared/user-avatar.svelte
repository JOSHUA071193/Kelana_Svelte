<script lang="ts">
	import { cn } from '$lib/utils';

	let {
		name,
		avatarColor,
		avatarUrl,
		class: className
	}: {
		name: string;
		avatarColor: string;
		avatarUrl?: string;
		class?: string;
	} = $props();

	function initials(value: string) {
		return value
			.split(' ')
			.map((p) => p[0])
			.slice(0, 2)
			.join('')
			.toUpperCase();
	}
</script>

{#if avatarUrl}
	<img
		src={avatarUrl}
		alt={name}
		class={cn('shrink-0 rounded-full object-cover', className)}
	/>
{:else}
	<span
		class={cn('flex shrink-0 items-center justify-center rounded-full font-semibold text-white', className)}
		style="background-color: {avatarColor}"
	>
		{initials(name)}
	</span>
{/if}
