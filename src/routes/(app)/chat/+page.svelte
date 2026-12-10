<script lang="ts">
	import { onMount, onDestroy, tick } from 'svelte';
	import { page } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import UserAvatar from '$lib/components/shared/user-avatar.svelte';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { formatTime } from '$lib/format';
	import { cn } from '$lib/utils';
	import { addDirectMessage, addRoomMessage, chat, loadDmThread, markConversationRead } from '$lib/chat-client.svelte';
	import Send from '@lucide/svelte/icons/send';
	import Users from '@lucide/svelte/icons/users';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Check from '@lucide/svelte/icons/check';
	import CheckCheck from '@lucide/svelte/icons/check-check';
	import type { DirectMessage } from '$lib/types';

	let { data } = $props();

	interface DisplayMessage {
		id: string;
		senderId: string;
		senderName: string;
		senderColor: string;
		senderAvatar?: string;
		text: string;
		createdAt: string;
		/** Your own DMs only: ✓ sent, grey ✓✓ delivered, blue ✓✓ read. */
		status?: 'sent' | 'delivered' | 'read';
	}

	const STATUS_LABEL = { sent: 'Terkirim', delivered: 'Diterima', read: 'Dibaca' } as const;

	let onlineIds = $derived(new Set(chat.onlineUsers.map((u) => u.id)));

	type PresenceFilter = 'all' | 'online' | 'offline';
	let presenceFilter = $state<PresenceFilter>('all');
	let filteredContacts = $derived(
		data.contacts.filter((c) => {
			if (presenceFilter === 'online') return onlineIds.has(c.id);
			if (presenceFilter === 'offline') return !onlineIds.has(c.id);
			return true;
		})
	);

	/** 'room' = the shared global room; any other value is a contact's user id (a private DM thread). */
	let active = $state<string>('room');
	let activeContact = $derived(data.contacts.find((c) => c.id === active));

	/** On mobile only one pane shows at a time — the conversation list, or the open thread. Desktop always shows both. */
	let mobileShowList = $state(true);
	let isDesktop = $state(false);
	let threadVisible = $derived(isDesktop || !mobileShowList);

	let visibleMessages = $derived<DisplayMessage[]>(
		active === 'room'
			? chat.roomMessages.map((m) => ({
					id: m.id,
					senderId: m.userId,
					senderName: m.userName,
					senderColor: m.avatarColor,
					senderAvatar: m.avatarUrl,
					text: m.message,
					createdAt: m.createdAt
				}))
			: (chat.dmThreads[active] ?? []).map((m: DirectMessage) => ({
					id: m.id,
					senderId: m.fromUserId,
					senderName: m.fromName,
					senderColor: m.fromAvatarColor,
					senderAvatar: m.fromAvatarUrl,
					text: m.message,
					createdAt: m.createdAt,
					status:
						m.fromUserId === chat.currentUserId ? (m.readAt ? 'read' : m.deliveredAt ? 'delivered' : 'sent') : undefined
				}))
	);

	let draft = $state('');
	let sending = $state(false);
	let scrollEl: HTMLDivElement | undefined = $state();

	let currentUserId = $derived(page.data.user?.id as string | undefined);

	async function scrollToBottom() {
		await tick();
		if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
	}

	async function selectConversation(target: string) {
		active = target;
		mobileShowList = false;
		if (target !== 'room') await loadDmThread(target);
		scrollToBottom();
	}

	// Keep the shared store informed of which conversation is actually on-screen, so
	// incoming messages for it don't get counted as unread / toasted while you're looking at it.
	$effect(() => {
		chat.openConversation = threadVisible ? active : null;
		if (threadVisible) markConversationRead(active);
	});

	// Auto-scroll whenever the open thread grows (new message sent or received).
	$effect(() => {
		if (visibleMessages.length && threadVisible) scrollToBottom();
	});

	onMount(() => {
		const preselect = page.url.searchParams.get('with');
		if (preselect && data.contacts.some((c) => c.id === preselect)) {
			selectConversation(preselect);
		}

		const mq = window.matchMedia('(min-width: 640px)');
		isDesktop = mq.matches;
		const handleChange = (e: MediaQueryListEvent) => (isDesktop = e.matches);
		mq.addEventListener('change', handleChange);

		scrollToBottom();

		return () => mq.removeEventListener('change', handleChange);
	});

	onDestroy(() => {
		chat.openConversation = null;
	});

	async function sendMessage(e: SubmitEvent) {
		e.preventDefault();
		const text = draft.trim();
		if (!text || sending) return;
		// The conversation the message was typed in, even if another is picked while it sends.
		const target = active;
		const isRoom = target === 'room';
		sending = true;
		draft = '';
		try {
			const endpoint = isRoom ? '/api/chat/send' : '/api/chat/dm/send';
			const body = isRoom ? { message: text } : { toUserId: target, message: text };
			const res = await fetch(endpoint, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			if (!res.ok) throw new Error();
			const { message } = await res.json();
			if (isRoom) addRoomMessage(message);
			else addDirectMessage(message);
		} catch {
			toast.error('Gagal mengirim pesan.');
			draft = text;
		} finally {
			sending = false;
		}
	}
</script>

<svelte:head>
	<title>Chat — Jaya Kelana ERP System</title>
</svelte:head>

<PageHeader title="Chat" />

<div class="grid h-[calc(100svh-12rem)] min-h-[420px] grid-cols-1 gap-4 sm:grid-cols-[240px_1fr]">
	<Card class={cn('overflow-hidden sm:flex sm:flex-col', mobileShowList ? 'flex flex-col' : 'hidden')}>
		<CardHeader class="pb-2">
			<CardTitle class="text-sm">Percakapan</CardTitle>
			<p class="text-xs text-muted-foreground">{chat.onlineUsers.length} online</p>
			<div class="mt-1 grid grid-cols-3 gap-1">
				{#each [{ value: 'all', label: 'Semua' }, { value: 'online', label: 'Online' }, { value: 'offline', label: 'Offline' }] as f (f.value)}
					<button
						type="button"
						onclick={() => (presenceFilter = f.value as PresenceFilter)}
						class={cn(
							'rounded-md px-1.5 py-1 text-[0.7rem] font-medium transition-colors',
							presenceFilter === f.value ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-accent'
						)}
					>
						{f.label}
					</button>
				{/each}
			</div>
		</CardHeader>
		<CardContent class="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-3">
			<button
				type="button"
				onclick={() => selectConversation('room')}
				class={cn(
					'flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent',
					active === 'room' && 'bg-accent'
				)}
			>
				<span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
					<Users class="size-3.5" />
				</span>
				<span class={cn('min-w-0 flex-1 truncate', chat.unreadRoom > 0 ? 'font-semibold' : 'font-medium')}>
					Semua (Room)
				</span>
				{#if chat.unreadRoom > 0}
					<span class="flex size-4.5 shrink-0 items-center justify-center rounded-full bg-destructive text-[0.65rem] font-medium text-destructive-foreground">
						{chat.unreadRoom > 99 ? '99+' : chat.unreadRoom}
					</span>
				{/if}
			</button>

			<div class="my-1.5 border-t"></div>

			{#each filteredContacts as c (c.id)}
				{@const contactUnread = chat.unreadDm[c.id] ?? 0}
				<button
					type="button"
					onclick={() => selectConversation(c.id)}
					class={cn(
						'flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent',
						active === c.id && 'bg-accent'
					)}
				>
					<span class="relative shrink-0">
						<UserAvatar name={c.name} avatarColor={c.avatarColor} avatarUrl={c.avatarUrl} class="size-7 text-[0.6rem]" />
						{#if onlineIds.has(c.id)}
							<span class="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-success ring-2 ring-card"></span>
						{/if}
					</span>
					<span class="min-w-0 flex-1">
						<span class={cn('block truncate', contactUnread > 0 ? 'font-semibold' : 'font-medium')}>{c.name}</span>
						{#if c.divisionName}
							<span class="block truncate text-xs text-muted-foreground">{c.divisionName}</span>
						{/if}
					</span>
					{#if contactUnread > 0}
						<span class="flex size-4.5 shrink-0 items-center justify-center rounded-full bg-destructive text-[0.65rem] font-medium text-destructive-foreground">
							{contactUnread > 99 ? '99+' : contactUnread}
						</span>
					{/if}
				</button>
			{:else}
				<p class="px-2 py-4 text-center text-xs text-muted-foreground">
					{presenceFilter === 'online' ? 'Tidak ada user online.' : presenceFilter === 'offline' ? 'Tidak ada user offline.' : 'Belum ada kontak.'}
				</p>
			{/each}
		</CardContent>
	</Card>

	<Card class={cn('overflow-hidden sm:flex sm:flex-col', mobileShowList ? 'hidden' : 'flex flex-col')}>
		<div class="flex items-center gap-2 border-b px-4 py-2.5">
			<Button
				type="button"
				variant="ghost"
				size="icon"
				class="-ml-1 size-8 shrink-0 sm:hidden"
				onclick={() => (mobileShowList = true)}
			>
				<ArrowLeft class="size-4" />
				<span class="sr-only">Kembali</span>
			</Button>
			{#if active === 'room'}
				<span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
					<Users class="size-3.5" />
				</span>
				<span class="text-sm font-medium">Semua (Room)</span>
			{:else if activeContact}
				<span class="relative shrink-0">
					<UserAvatar
						name={activeContact.name}
						avatarColor={activeContact.avatarColor}
						avatarUrl={activeContact.avatarUrl}
						class="size-7 text-[0.6rem]"
					/>
					{#if onlineIds.has(activeContact.id)}
						<span class="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-success ring-2 ring-card"></span>
					{/if}
				</span>
				<span class="text-sm font-medium">{activeContact.name}</span>
				<span class="text-xs text-muted-foreground">{onlineIds.has(activeContact.id) ? 'Online' : 'Offline'}</span>
			{/if}
		</div>

		<div bind:this={scrollEl} class="flex-1 space-y-3 overflow-y-auto p-4">
			{#each visibleMessages as m (m.id)}
				{@const isMe = m.senderId === currentUserId}
				<div class={cn('flex items-end gap-2', isMe && 'flex-row-reverse')}>
					<UserAvatar name={m.senderName} avatarColor={m.senderColor} avatarUrl={m.senderAvatar} class="size-7 shrink-0 text-[0.6rem]" />
					<div class={cn('flex max-w-[75%] flex-col gap-0.5', isMe && 'items-end')}>
						<div class={cn('flex items-baseline gap-2', isMe && 'flex-row-reverse')}>
							<span class="text-xs font-medium">{isMe ? 'Anda' : m.senderName}</span>
							<span class="flex items-center gap-0.5 text-[0.65rem] text-muted-foreground">
								{formatTime(m.createdAt)}
								{#if m.status}
									{@const Icon = m.status === 'sent' ? Check : CheckCheck}
									<Icon class={cn('size-3.5', m.status === 'read' && 'text-sky-500')} aria-label={STATUS_LABEL[m.status]} />
									<span class="sr-only">{STATUS_LABEL[m.status]}</span>
								{/if}
							</span>
						</div>
						<div
							class={cn(
								'rounded-lg px-3 py-2 text-sm break-words whitespace-pre-wrap',
								isMe ? 'bg-primary text-primary-foreground' : 'bg-muted'
							)}
						>
							{m.text}
						</div>
					</div>
				</div>
			{:else}
				<div class="flex h-full items-center justify-center text-center text-sm text-muted-foreground">
					{active === 'room' ? 'Belum ada pesan. Mulai percakapan!' : `Mulai percakapan dengan ${activeContact?.name ?? ''}.`}
				</div>
			{/each}
		</div>
		<form onsubmit={sendMessage} class="flex items-center gap-2 border-t p-3">
			<Input bind:value={draft} placeholder="Tulis pesan..." autocomplete="off" class="flex-1" />
			<Button type="submit" size="icon" disabled={sending || !draft.trim()}>
				<Send class="size-4" />
				<span class="sr-only">Kirim</span>
			</Button>
		</form>
	</Card>
</div>
