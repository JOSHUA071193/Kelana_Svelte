import { toast } from 'svelte-sonner';
import type { ChatMessage, DirectMessage, OnlineUser } from './types';

/**
 * App-wide chat connection: one SSE stream kept open for the whole
 * authenticated session (started from the root `(app)` layout), not just
 * while the /chat page is mounted. This is what lets the topbar show a live
 * unread badge and pop toast notifications from any page.
 */
export const chat = $state<{
	currentUserId: string;
	roomMessages: ChatMessage[];
	onlineUsers: OnlineUser[];
	dmThreads: Record<string, DirectMessage[]>;
	loadedThreads: Set<string>;
	unreadRoom: number;
	unreadDm: Record<string, number>;
	/** Which conversation ('room' or a user id) the /chat page currently has visibly open — null when the page isn't mounted/visible. Messages for the open conversation never count as unread. */
	openConversation: string | null;
}>({
	currentUserId: '',
	roomMessages: [],
	onlineUsers: [],
	dmThreads: {},
	loadedThreads: new Set(),
	unreadRoom: 0,
	unreadDm: {},
	openConversation: null
});

export function totalUnread(): number {
	return chat.unreadRoom + Object.values(chat.unreadDm).reduce((sum, n) => sum + n, 0);
}

let eventSource: EventSource | undefined;
let initialized = false;

function notifyNewMessage(fromName: string, text: string, conversationKey: string) {
	toast.message(fromName, {
		description: text.length > 120 ? `${text.slice(0, 120)}…` : text,
		action: {
			label: 'Buka',
			onClick: () => {
				window.location.href =
					conversationKey === 'room' ? '/chat' : `/chat?with=${encodeURIComponent(conversationKey)}`;
			}
		}
	});
}

export async function markConversationRead(conversationKey: string) {
	if (conversationKey === 'room') {
		chat.unreadRoom = 0;
	} else if (chat.unreadDm[conversationKey]) {
		chat.unreadDm = { ...chat.unreadDm, [conversationKey]: 0 };
	}
	try {
		await fetch('/api/chat/read', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ conversation: conversationKey })
		});
	} catch {
		// Best-effort — local unread count already cleared; a reload will just re-sync from the server.
	}
}

export async function loadDmThread(userId: string) {
	if (chat.loadedThreads.has(userId)) return;
	const res = await fetch(`/api/chat/dm/${userId}`);
	if (res.ok) {
		const body = await res.json();
		chat.dmThreads = { ...chat.dmThreads, [userId]: body.messages };
		chat.loadedThreads = new Set(chat.loadedThreads).add(userId);
	}
}

export function initChatClient(opts: {
	userId: string;
	initialMessages: ChatMessage[];
	initialOnlineUsers: OnlineUser[];
	initialUnreadRoom: number;
	initialUnreadDm: Record<string, number>;
}) {
	if (initialized) return;
	initialized = true;

	chat.currentUserId = opts.userId;
	chat.roomMessages = opts.initialMessages;
	chat.onlineUsers = opts.initialOnlineUsers;
	chat.unreadRoom = opts.initialUnreadRoom;
	chat.unreadDm = opts.initialUnreadDm;

	eventSource = new EventSource('/api/chat/events');

	// EventSource reconnects by itself after a dropped stream; the server then re-sends the room
	// history and presence, but DMs sent while it was down never arrived. Fetch those threads again.
	let connectedOnce = false;
	eventSource.addEventListener('open', () => {
		if (!connectedOnce) {
			connectedOnce = true;
			return;
		}
		chat.loadedThreads = new Set();
		const open = chat.openConversation;
		if (open && open !== 'room') void loadDmThread(open);
	});

	eventSource.addEventListener('history', (e) => {
		chat.roomMessages = JSON.parse((e as MessageEvent).data);
	});

	eventSource.addEventListener('message', (e) => {
		const msg: ChatMessage = JSON.parse((e as MessageEvent).data);
		chat.roomMessages = [...chat.roomMessages, msg];
		if (msg.userId === chat.currentUserId) return;

		if (chat.openConversation === 'room') {
			markConversationRead('room');
		} else {
			chat.unreadRoom += 1;
			notifyNewMessage(msg.userName, msg.message, 'room');
		}
	});

	eventSource.addEventListener('presence', (e) => {
		chat.onlineUsers = JSON.parse((e as MessageEvent).data);
	});

	// This account just logged in somewhere else, which already deleted the session behind
	// this tab. Going straight to /login with the new login's device baked into the query
	// string is deliberate: hooks.server.ts's own passive check only ever sees a dead cookie,
	// with no idea why, so this is the one path that can say exactly what happened while it's
	// still fresh — a full navigation (not goto) also tears down this SSE connection and every
	// other bit of in-memory app state along the way.
	eventSource.addEventListener('force-logout', (e) => {
		const { device, ip } = JSON.parse((e as MessageEvent).data) as { device: string; ip: string | null };
		const params = new URLSearchParams({ notice: 'session-ended', device });
		if (ip) params.set('ip', ip);
		window.location.href = `/login?${params}`;
	});

	eventSource.addEventListener('dm', (e) => {
		const msg: DirectMessage = JSON.parse((e as MessageEvent).data);
		const otherUserId = msg.fromUserId === chat.currentUserId ? msg.toUserId : msg.fromUserId;
		chat.dmThreads = { ...chat.dmThreads, [otherUserId]: [...(chat.dmThreads[otherUserId] ?? []), msg] };
		if (msg.fromUserId === chat.currentUserId) return;

		if (chat.openConversation === otherUserId) {
			markConversationRead(otherUserId);
		} else {
			chat.unreadDm = { ...chat.unreadDm, [otherUserId]: (chat.unreadDm[otherUserId] ?? 0) + 1 };
			notifyNewMessage(msg.fromName, msg.message, otherUserId);
		}
	});
}
