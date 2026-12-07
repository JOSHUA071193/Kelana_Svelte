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

	/** `compact`: the tab-bar size, the avatar with the name and division in small type (avatar only below md). */
	let { user, compact = false }: { user: SessionUser; compact?: boolean } = $props();
	let logoutForm: HTMLFormElement | undefined = $state();
	/** The division, or Administrator for an admin without one. */
	const role = $derived(user.divisionName ?? (user.isAdmin ? 'Administrator' : 'Tanpa Divisi'));
</script>

{#snippet trigger(props: Record<string, unknown>)}
	<button
		{...props}
		type="button"
		class="flex w-full items-center gap-2 rounded-md text-left text-sm transition-colors hover:bg-accent {compact ? 'py-0.5 pr-1.5 pl-0.5' : 'px-2 py-1.5'}"
	>
		<UserAvatar name={user.name} avatarColor={user.avatarColor} avatarUrl={user.avatarUrl} class="{compact ? 'size-7' : 'size-8'} shrink-0 text-xs" />
		<span class="hidden min-w-0 flex-col leading-tight {compact ? 'max-w-44 md:flex' : 'sm:flex'}">
			<span class="truncate font-medium {compact ? 'text-xs' : ''}">{user.name}</span>
			<span class="truncate text-muted-foreground {compact ? 'text-[11px]' : 'text-xs'}">{role}</span>
		</span>
		<ChevronsUpDown class="ml-auto hidden size-3.5 shrink-0 text-muted-foreground {compact ? 'md:block' : 'sm:block'}" />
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
			<p class="truncate text-xs text-muted-foreground">{role}</p>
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
