<script lang="ts">
	import { goto } from '$app/navigation';
	import type { SessionUser } from '$lib/types';
	import UserAvatar from '$lib/components/shared/user-avatar.svelte';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { mergeProps } from 'bits-ui';
	import Tip from '$lib/components/shared/tip.svelte';
	import UserRound from '@lucide/svelte/icons/user-round';
	import LogOut from '@lucide/svelte/icons/log-out';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';

	/** `compact`: just the avatar (the menu it opens still shows the name and division). */
	let { user, compact = false }: { user: SessionUser; compact?: boolean } = $props();
	let logoutForm: HTMLFormElement | undefined = $state();
</script>

{#snippet trigger(props: Record<string, unknown>)}
	<button
		{...props}
		type="button"
		class="flex w-full items-center gap-2 rounded-md text-left text-sm transition-colors hover:bg-accent {compact ? 'p-0.5' : 'px-2 py-1.5'}"
	>
		<UserAvatar name={user.name} avatarColor={user.avatarColor} avatarUrl={user.avatarUrl} class="{compact ? 'size-7' : 'size-8'} text-xs" />
		{#if !compact}
			<span class="hidden min-w-0 flex-col leading-tight sm:flex">
				<span class="truncate font-medium">{user.name}</span>
				<span class="truncate text-xs text-muted-foreground">{user.divisionName ?? 'Tanpa Divisi'}</span>
			</span>
			<ChevronsUpDown class="ml-auto hidden size-3.5 text-muted-foreground sm:block" />
		{/if}
	</button>
{/snippet}

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			{#if compact}
				<Tip label={user.name}>
					{#snippet children(tip)}
						{@render trigger(mergeProps(props, tip))}
					{/snippet}
				</Tip>
			{:else}
				{@render trigger(props)}
			{/if}
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="w-56">
		<div class="px-2 py-1.5">
			<p class="truncate text-sm font-medium">{user.name}</p>
			<p class="truncate text-xs text-muted-foreground">{user.divisionName ?? 'Tanpa Divisi'}</p>
		</div>
		<DropdownMenu.Separator />
		<DropdownMenu.Item class="cursor-pointer" onSelect={() => goto('/profile')}>
			<UserRound />
			Profil Saya
		</DropdownMenu.Item>
		<DropdownMenu.Separator />
		<form method="POST" action="/logout" bind:this={logoutForm} class="hidden"></form>
		<DropdownMenu.Item
			variant="destructive"
			class="cursor-pointer"
			onSelect={() => logoutForm?.requestSubmit()}
		>
			<LogOut />
			Log out
		</DropdownMenu.Item>
	</DropdownMenu.Content>
</DropdownMenu.Root>
