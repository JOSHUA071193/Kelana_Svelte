<script lang="ts">
	import type { SessionUser } from '$lib/types';
	import { Button } from '$lib/components/ui/button';
	import Tip from '$lib/components/shared/tip.svelte';
	import UserMenu from './user-menu.svelte';
	import ThemePicker from './theme-picker.svelte';
	import InstallAppButton from './install-app-button.svelte';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import { totalUnread } from '$lib/chat-client.svelte';

	/**
	 * The controls at the right end of the header: install, chat, theme and the user menu. Shared by
	 * the top bar (small screens) and the tab bar (desktop, where the top bar is gone to give the page
	 * more room); `compact` shows the user as an avatar only so the tab row keeps its height.
	 */
	let { user, compact = false }: { user: SessionUser; compact?: boolean } = $props();

	let unreadCount = $derived(totalUnread());
</script>

<div class="flex shrink-0 items-center gap-1">
	<InstallAppButton />
	<Tip label={unreadCount > 0 ? `Chat (${unreadCount} belum dibaca)` : 'Chat'}>
		{#snippet children(tip)}
			<Button {...tip} href="/chat" variant="ghost" size="icon" class="relative {compact ? 'size-8' : ''}">
				<MessageCircle class="size-4.5" />
				{#if unreadCount > 0}
					<span
						class="absolute top-0.5 right-0.5 flex size-4 min-w-4 items-center justify-center rounded-full bg-destructive px-0.5 text-[0.6rem] leading-none font-medium text-destructive-foreground"
					>
						{unreadCount > 99 ? '99+' : unreadCount}
					</span>
				{/if}
				<span class="sr-only">Chat{unreadCount > 0 ? ` (${unreadCount} belum dibaca)` : ''}</span>
			</Button>
		{/snippet}
	</Tip>
	<ThemePicker />
	<UserMenu {user} {compact} />
</div>
