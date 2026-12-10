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

/**
 * Puts a message the server just saved into its thread. Called both with the send request's own
 * reply — so your message shows the moment Enter is pressed, not only once the event stream
 * echoes it back (a slow or reconnecting stream used to leave it missing) — and from that echo;
 * whichever comes second is skipped by id.
 */
export function addRoomMessage(msg: ChatMessage): boolean {
	if (chat.roomMessages.some((m) => m.id === msg.id)) return false;
	chat.roomMessages = [...chat.roomMessages, msg];
	return true;
}

/** As `addRoomMessage`, for a direct message; files it under the other person's thread. */
export function addDirectMessage(msg: DirectMessage): boolean {
	const otherUserId = msg.fromUserId === chat.currentUserId ? msg.toUserId : msg.fromUserId;
	const thread = chat.dmThreads[otherUserId] ?? [];
	if (thread.some((m) => m.id === msg.id)) return false;
	chat.dmThreads = { ...chat.dmThreads, [otherUserId]: [...thread, msg] };
	return true;
}

type ChatEvent = 'open' | 'history' | 'message' | 'presence' | 'force-logout' | 'dm';
const STREAM_EVENTS: ChatEvent[] = ['history', 'message', 'presence', 'force-logout', 'dm'];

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

	// The page itself was rendered with fresh data, so the first time a stream opens there is
	// nothing to catch up on. Every later "open" follows a gap (a dropped stream, or the tab that
	// held it closing): DMs sent meanwhile never arrived, so the open thread is fetched again.
	let caughtUp = true;
	function handle(type: ChatEvent, data: unknown) {
		switch (type) {
			case 'open': {
				if (caughtUp) {
					caughtUp = false;
					return;
				}
				chat.loadedThreads = new Set();
				const open = chat.openConversation;
				if (open && open !== 'room') void loadDmThread(open);
				return;
			}
			case 'history':
				chat.roomMessages = data as ChatMessage[];
				return;
			case 'presence':
				chat.onlineUsers = data as OnlineUser[];
				return;
			case 'message': {
				const msg = data as ChatMessage;
				if (!addRoomMessage(msg) || msg.userId === chat.currentUserId) return;
				if (chat.openConversation === 'room') {
					markConversationRead('room');
				} else {
					chat.unreadRoom += 1;
					notifyNewMessage(msg.userName, msg.message, 'room');
				}
				return;
			}
			case 'dm': {
				const msg = data as DirectMessage;
				const otherUserId = msg.fromUserId === chat.currentUserId ? msg.toUserId : msg.fromUserId;
				if (!addDirectMessage(msg) || msg.fromUserId === chat.currentUserId) return;
				if (chat.openConversation === otherUserId) {
					markConversationRead(otherUserId);
				} else {
					chat.unreadDm = { ...chat.unreadDm, [otherUserId]: (chat.unreadDm[otherUserId] ?? 0) + 1 };
					notifyNewMessage(msg.fromName, msg.message, otherUserId);
				}
				return;
			}
			case 'force-logout': {
				// This account just logged in somewhere else, which already deleted the session behind
				// this tab. Going straight to /login with the new login's device in the query string is
				// deliberate: hooks.server.ts's own passive check only ever sees a dead cookie, with no
				// idea why. A full navigation (not goto) also tears down every bit of in-memory state.
				const { device, ip } = data as { device: string; ip: string | null };
				const params = new URLSearchParams({ notice: 'session-ended', device });
				if (ip) params.set('ip', ip);
				window.location.href = `/login?${params}`;
				return;
			}
		}
	}

	/** Opens the server's event stream in this tab; `relay` passes each event on to the other tabs. */
	function connect(relay?: BroadcastChannel) {
		const source = new EventSource('/api/chat/events');
		source.addEventListener('open', () => {
			handle('open', null);
			relay?.postMessage({ type: 'open', data: null });
		});
		for (const type of STREAM_EVENTS) {
			source.addEventListener(type, (e) => {
				const data = JSON.parse((e as MessageEvent).data);
				// Others first: a force-logout navigates this tab away.
				relay?.postMessage({ type, data });
				handle(type, data);
			});
		}
		return source;
	}

	// One stream for all the app's tabs, not one each. Over HTTP/1.1 (the dev server, a site
	// without HTTPS) a browser keeps at most 6 connections per address, and every open stream
	// holds one for good: with a few tabs open, a new tab's stream — and then even the request
	// that sends a message — waited in line, so messages went out late and notifications never
	// came. One tab holds a lock and the stream and relays each event to the rest; when it
	// closes, the lock passes to another tab, which opens the stream in its place.
	if (typeof BroadcastChannel === 'undefined' || !navigator.locks) {
		// Web Locks need a secure context (HTTPS or localhost): fall back to a stream per tab.
		connect();
		return;
	}
	const name = `kelana-chat-${opts.userId}`;
	const channel = new BroadcastChannel(name);
	channel.onmessage = (e: MessageEvent<{ type: ChatEvent; data: unknown }>) => handle(e.data.type, e.data.data);
	const lead = () => {
		connect(channel);
		// Held until the tab closes.
		return new Promise<never>(() => {});
	};
	void navigator.locks.request(name, { ifAvailable: true }, (lock) => {
		if (lock) return lead();
		// Another tab has the stream already open, so the next "open" relayed from it means a gap.
		caughtUp = false;
		return navigator.locks.request(name, lead);
	});
}
