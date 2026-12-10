<script lang="ts">
	import { onMount, onDestroy, tick } from 'svelte';
	import { page } from '$app/state';
	import PageHeader from '$lib/components/shared/page-header.svelte';
	import UserAvatar from '$lib/components/shared/user-avatar.svelte';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Button } from '$lib/components/ui/button';
	import * as Dialog from '$lib/components/ui/dialog';
	import { toast } from '$lib/components/ui/sonner';
	import { formatTime } from '$lib/format';
	import { cn } from '$lib/utils';
	import { addDirectMessage, addRoomMessage, chat, loadDmThread, markConversationRead } from '$lib/chat-client.svelte';
	import Send from '@lucide/svelte/icons/send';
	import Users from '@lucide/svelte/icons/users';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Check from '@lucide/svelte/icons/check';
	import CheckCheck from '@lucide/svelte/icons/check-check';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import FileText from '@lucide/svelte/icons/file-text';
	import Download from '@lucide/svelte/icons/download';
	import X from '@lucide/svelte/icons/x';
	import Upload from '@lucide/svelte/icons/upload';
	import type { ChatAttachment, ChatMessage, DirectMessage } from '$lib/types';

	let { data } = $props();

	interface DisplayMessage {
		id: string;
		senderId: string;
		senderName: string;
		senderColor: string;
		senderAvatar?: string;
		text: string;
		createdAt: string;
		attachment?: ChatAttachment;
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
					createdAt: m.createdAt,
					attachment: m.attachment
				}))
			: (chat.dmThreads[active] ?? []).map((m: DirectMessage) => ({
					id: m.id,
					senderId: m.fromUserId,
					senderName: m.fromName,
					senderColor: m.fromAvatarColor,
					senderAvatar: m.fromAvatarUrl,
					text: m.message,
					createdAt: m.createdAt,
					attachment: m.attachment,
					status:
						m.fromUserId === chat.currentUserId ? (m.readAt ? 'read' : m.deliveredAt ? 'delivered' : 'sent') : undefined
				}))
	);

	let draft = $state('');
	let sending = $state(false);

	// Files waiting to be sent — picked with the paperclip, pasted (a screenshot) or dropped on the
	// conversation. Each goes as its own message, the typed text as the first one's caption.
	const MAX_FILE_BYTES = 10 * 1024 * 1024;
	const ACCEPT = '.jpg,.jpeg,.png,.gif,.webp,.bmp,.pdf,.txt,.csv,.xls,.xlsx,.doc,.docx,.ppt,.pptx,.zip,.rar,.7z';
	let pending = $state<{ file: File; url?: string }[]>([]);
	let fileInput: HTMLInputElement | undefined = $state();
	let dragDepth = $state(0);

	/**
	 * The file or photo opened in a popup — one waiting to be sent, or one in the conversation
	 * (with `download`). Photos show full size, PDFs in the browser's viewer, text and CSV as
	 * text; anything else (Excel, Word, zip) has no preview in a browser and offers the download.
	 */
	type PreviewKind = 'image' | 'pdf' | 'text' | 'other';
	let lightbox = $state<{ kind: PreviewKind; src: string; name: string; size: number; download?: string; text?: string } | null>(null);
	const MAX_PREVIEW_CHARS = 200_000;

	function previewKind(type: string): PreviewKind {
		if (type.startsWith('image/')) return 'image';
		if (type === 'application/pdf') return 'pdf';
		if (type === 'text/plain' || type === 'text/csv') return 'text';
		return 'other';
	}

	function openPreview(kind: PreviewKind, src: string, name: string, size: number, download?: string, loadText?: () => Promise<string>) {
		const box = { kind, src, name, size, download, text: undefined as string | undefined };
		lightbox = box;
		if (kind !== 'text' || !loadText) return;
		loadText()
			.then((text) => {
				if (lightbox?.src !== src) return;
				lightbox.text = text.length > MAX_PREVIEW_CHARS ? `${text.slice(0, MAX_PREVIEW_CHARS)}\n…` : text;
			})
			.catch(() => lightbox?.src === src && (lightbox.text = 'File tidak bisa dimuat.'));
	}

	function openSent(att: ChatAttachment) {
		const src = fileUrl(att);
		openPreview(previewKind(att.contentType), src, att.name, att.size, `${src}?download`, () =>
			fetch(src).then((r) => (r.ok ? r.text() : Promise.reject()))
		);
	}

	function openPending(item: { file: File; url?: string }) {
		if (!item.url) return;
		// Windows often hands a .csv over as an Excel type; the server goes by the extension, so this does too.
		const name = item.file.name.toLowerCase();
		const type = /\.(csv|txt)$/.test(name) ? 'text/plain' : name.endsWith('.pdf') ? 'application/pdf' : item.file.type;
		openPreview(previewKind(type), item.url, item.file.name, item.file.size, undefined, () => item.file.text());
	}

	const fileUrl = (a: ChatAttachment) => `/api/chat/file/${a.id}`;
	const isImage = (type: string) => type.startsWith('image/');

	function formatSize(bytes: number) {
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
		return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	}

	function addFiles(files: File[]) {
		for (let file of files) {
			if (file.size > MAX_FILE_BYTES) {
				toast.error(`${file.name} lebih dari 10 MB.`);
				continue;
			}
			// A pasted screenshot arrives as "image.png"; give it a name that says when it was taken.
			if (/^image\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name) || !file.name) {
				const stamp = new Date().toLocaleString('sv-SE').replace(/[-: ]/g, '').slice(0, 14);
				const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
				file = new File([file], `screenshot-${stamp.slice(0, 8)}-${stamp.slice(8)}.${ext}`, { type: file.type });
			}
			pending.push({ file, url: URL.createObjectURL(file) });
		}
	}

	function removePending(index: number) {
		const [item] = pending.splice(index, 1);
		if (item?.url) URL.revokeObjectURL(item.url);
	}

	function clearPending() {
		for (const item of pending) if (item.url) URL.revokeObjectURL(item.url);
		pending = [];
	}

	function onPaste(e: ClipboardEvent) {
		const files = [...(e.clipboardData?.files ?? [])];
		if (!files.length) return;
		e.preventDefault();
		addFiles(files);
	}

	const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;

	function onDragEnter(e: DragEvent) {
		if (!hasFiles(e)) return;
		e.preventDefault();
		dragDepth++;
	}

	function onDragOver(e: DragEvent) {
		if (!hasFiles(e)) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
	}

	function onDragLeave(e: DragEvent) {
		if (hasFiles(e)) dragDepth = Math.max(0, dragDepth - 1);
	}

	function onDrop(e: DragEvent) {
		if (!hasFiles(e)) return;
		e.preventDefault();
		dragDepth = 0;
		addFiles([...(e.dataTransfer?.files ?? [])]);
	}
	let scrollEl: HTMLDivElement | undefined = $state();

	let currentUserId = $derived(page.data.user?.id as string | undefined);

	async function scrollToBottom() {
		await tick();
		if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
	}

	async function selectConversation(target: string) {
		if (target !== active) clearPending();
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
		clearPending();
		chat.openConversation = null;
	});

	/** Posts one message; resolves to the saved message, or throws with the server's reason. */
	async function post(endpoint: string, body: BodyInit, json: boolean) {
		const res = await fetch(endpoint, {
			method: 'POST',
			headers: json ? { 'Content-Type': 'application/json' } : undefined,
			body
		});
		const data = await res.json().catch(() => null);
		if (!res.ok) throw new Error(data?.message ?? 'Gagal mengirim pesan.');
		return data.message;
	}

	async function sendMessage(e: SubmitEvent) {
		e.preventDefault();
		const text = draft.trim();
		const files = pending.map((p) => p.file);
		if ((!text && !files.length) || sending) return;
		// The conversation the message was typed in, even if another is picked while it sends.
		const target = active;
		const isRoom = target === 'room';
		const endpoint = isRoom ? '/api/chat/send' : '/api/chat/dm/send';
		const add = (message: unknown) => (isRoom ? addRoomMessage(message as ChatMessage) : addDirectMessage(message as DirectMessage));
		sending = true;
		draft = '';
		const failed: File[] = [];
		let textSent = !text;
		try {
			if (!files.length) {
				add(await post(endpoint, JSON.stringify(isRoom ? { message: text } : { toUserId: target, message: text }), true));
				textSent = true;
			}
			for (const [i, file] of files.entries()) {
				const form = new FormData();
				form.set('file', file);
				if (i === 0 && text) form.set('message', text);
				if (!isRoom) form.set('toUserId', target);
				try {
					add(await post(endpoint, form, false));
					if (i === 0) textSent = true;
				} catch (err) {
					failed.push(file);
					toast.error(`${file.name}: ${(err as Error).message}`);
				}
			}
		} catch (err) {
			toast.error((err as Error).message);
		} finally {
			sending = false;
			// What didn't go stays in the box, to try again.
			if (!textSent) draft = text;
			const keep = pending.filter((p) => failed.includes(p.file));
			for (const p of pending) if (p.url && !keep.includes(p)) URL.revokeObjectURL(p.url);
			pending = keep;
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

	<Card
		class={cn('relative overflow-hidden sm:flex sm:flex-col', mobileShowList ? 'hidden' : 'flex flex-col')}
		ondragenter={onDragEnter}
		ondragover={onDragOver}
		ondragleave={onDragLeave}
		ondrop={onDrop}
	>
		{#if dragDepth > 0}
			<div
				class="pointer-events-none absolute inset-2 z-10 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary bg-background/90 text-sm font-medium"
			>
				<Upload class="size-8 text-primary" />
				Lepas file atau foto di sini
			</div>
		{/if}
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
						{#if m.attachment}
							{@const att = m.attachment}
							{#if isImage(att.contentType)}
								<button
									type="button"
									title="Lihat {att.name}"
									class="block cursor-zoom-in"
									onclick={() => openSent(att)}
								>
									<img
										src={fileUrl(att)}
										alt={att.name}
										loading="lazy"
										class="max-h-64 max-w-full rounded-lg border bg-muted object-contain"
										onload={() => m.id === visibleMessages.at(-1)?.id && scrollToBottom()}
									/>
								</button>
							{:else}
								<div class="flex max-w-72 items-center rounded-lg border bg-muted/50 text-sm hover:bg-muted">
									<button
										type="button"
										class="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-3 text-left"
										title="Lihat {att.name}"
										onclick={() => openSent(att)}
									>
										<FileText class="size-8 shrink-0 text-muted-foreground" />
										<span class="min-w-0 flex-1">
											<span class="block truncate font-medium">{att.name}</span>
											<span class="text-xs text-muted-foreground">{formatSize(att.size)}</span>
										</span>
									</button>
									<a href="{fileUrl(att)}?download" download={att.name} class="shrink-0 px-3 py-2 text-muted-foreground hover:text-foreground" title="Unduh {att.name}">
										<Download class="size-4" />
										<span class="sr-only">Unduh {att.name}</span>
									</a>
								</div>
							{/if}
						{/if}
						{#if m.text}
							<div
								class={cn(
									'rounded-lg px-3 py-2 text-sm break-words whitespace-pre-wrap',
									isMe ? 'bg-primary text-primary-foreground' : 'bg-muted'
								)}
							>
								{m.text}
							</div>
						{/if}
					</div>
				</div>
			{:else}
				<div class="flex h-full items-center justify-center text-center text-sm text-muted-foreground">
					{active === 'room' ? 'Belum ada pesan. Mulai percakapan!' : `Mulai percakapan dengan ${activeContact?.name ?? ''}.`}
				</div>
			{/each}
		</div>
		{#if pending.length}
			<div class="flex gap-2 overflow-x-auto border-t px-3 pt-3">
				{#each pending as item, i (item)}
					<div class="relative shrink-0">
						{#if isImage(item.file.type)}
							<button type="button" title="Lihat {item.file.name}" class="block cursor-zoom-in" onclick={() => openPending(item)}>
								<img src={item.url} alt={item.file.name} class="size-20 rounded-md border bg-muted object-contain" />
							</button>
						{:else}
							<button
								type="button"
								title="Lihat {item.file.name}"
								class="flex h-20 w-44 items-center gap-2 rounded-md border bg-muted/50 px-2 text-left text-xs hover:bg-muted"
								onclick={() => openPending(item)}
							>
								<FileText class="size-6 shrink-0 text-muted-foreground" />
								<span class="min-w-0">
									<span class="block truncate font-medium">{item.file.name}</span>
									<span class="text-muted-foreground">{formatSize(item.file.size)}</span>
								</span>
							</button>
						{/if}
						<button
							type="button"
							class="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-foreground text-background shadow"
							onclick={() => removePending(i)}
							title="Hapus {item.file.name}"
						>
							<X class="size-3" />
							<span class="sr-only">Hapus {item.file.name}</span>
						</button>
					</div>
				{/each}
			</div>
		{/if}
		<form onsubmit={sendMessage} class="flex items-center gap-2 border-t p-3" class:border-t-0={pending.length > 0}>
			<input
				bind:this={fileInput}
				type="file"
				multiple
				accept={ACCEPT}
				class="hidden"
				onchange={(e) => {
					addFiles([...(e.currentTarget.files ?? [])]);
					e.currentTarget.value = '';
				}}
			/>
			<Button type="button" variant="ghost" size="icon" class="shrink-0" onclick={() => fileInput?.click()} title="Lampirkan file atau foto">
				<Paperclip class="size-4" />
				<span class="sr-only">Lampirkan file atau foto</span>
			</Button>
			<Input
				bind:value={draft}
				placeholder={pending.length ? 'Tambahkan keterangan...' : 'Tulis pesan, atau tempel screenshot...'}
				autocomplete="off"
				class="flex-1"
				onpaste={onPaste}
			/>
			<Button type="submit" size="icon" disabled={sending || (!draft.trim() && !pending.length)}>
				<Send class="size-4" />
				<span class="sr-only">Kirim</span>
			</Button>
		</form>
	</Card>
</div>

<Dialog.Root open={lightbox !== null} onOpenChange={(open) => !open && (lightbox = null)}>
	<Dialog.Content class="w-auto max-w-[95vw] gap-3 p-3 sm:max-w-[95vw]">
		{#if lightbox}
			<Dialog.Title class="truncate pr-8 text-sm">{lightbox.name}</Dialog.Title>
			{#if lightbox.kind === 'image'}
				<img src={lightbox.src} alt={lightbox.name} class="max-h-[80vh] max-w-[90vw] rounded-md object-contain" />
			{:else if lightbox.kind === 'pdf'}
				<iframe src={lightbox.src} title={lightbox.name} class="h-[80vh] w-[90vw] max-w-5xl rounded-md border bg-white"></iframe>
			{:else if lightbox.kind === 'text'}
				<pre class="max-h-[75vh] w-[90vw] max-w-4xl overflow-auto rounded-md border bg-muted p-3 font-mono text-xs whitespace-pre">{lightbox.text ??
						'Memuat…'}</pre>
			{:else}
				<div class="flex w-[min(90vw,24rem)] flex-col items-center gap-2 px-4 py-6 text-center">
					<FileText class="size-14 text-muted-foreground" />
					<p class="font-medium break-all">{lightbox.name}</p>
					<p class="text-xs text-muted-foreground">{formatSize(lightbox.size)}</p>
					<p class="text-sm text-muted-foreground">
						Jenis file ini tidak bisa ditampilkan di browser.{lightbox.download ? ' Unduh untuk membukanya.' : ''}
					</p>
				</div>
			{/if}
			{#if lightbox.download}
				<div class="flex justify-end">
					<Button href={lightbox.download} download={lightbox.name} variant="outline" size="sm">
						<Download class="size-4" />
						Unduh
					</Button>
				</div>
			{/if}
		{/if}
	</Dialog.Content>
</Dialog.Root>
