import { toast } from 'svelte-sonner';
import type { ChatAttachment, ChatMessage, DirectMessage, DmReceipt, OnlineUser } from './types';

/** A message as one line of text — its caption, or what it carries when it is only a file or photo. */
export function messagePreview(text: string, attachment?: ChatAttachment): string {
	if (text) return text;
	if (!attachment) return '';
	return attachment.contentType.startsWith('image/') ? '📷 Foto' : `📎 ${attachment.name}`;
}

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

type ChatEvent = 'open' | 'ping' | 'history' | 'message' | 'presence' | 'force-logout' | 'dm' | 'dm-receipt' | 'dm-thread';
const STREAM_EVENTS: ChatEvent[] = ['history', 'message', 'presence', 'force-logout', 'dm', 'dm-receipt'];

/** Moves the ticks on DMs this user sent: delivered (grey ✓✓) or read (blue ✓✓). */
function applyReceipt(receipt: DmReceipt) {
	const me = chat.currentUserId;
	const threads = receipt.kind === 'read' ? [receipt.by] : Object.keys(chat.dmThreads);
	const ids = receipt.kind === 'delivered' ? new Set(receipt.ids) : null;
	const upTo = Date.parse(receipt.at);
	for (const userId of threads) {
		const thread = chat.dmThreads[userId];
		if (!thread) continue;
		let changed = false;
		const next = thread.map((m) => {
			if (m.fromUserId !== me) return m;
			if (ids) {
				if (!ids.has(m.id) || m.deliveredAt) return m;
				changed = true;
				return { ...m, deliveredAt: receipt.at };
			}
			if (m.readAt || Date.parse(m.createdAt) > upTo) return m;
			changed = true;
			return { ...m, readAt: receipt.at, deliveredAt: m.deliveredAt ?? receipt.at };
		});
		if (changed) chat.dmThreads = { ...chat.dmThreads, [userId]: next };
	}
}

/** Takes the ticks of this user's DMs from a freshly fetched thread (polling has no receipts pushed). */
function syncTicks(userId: string, fetched: DirectMessage[]) {
	const thread = chat.dmThreads[userId];
	if (!thread) return;
	const byId = new Map(fetched.map((m) => [m.id, m]));
	let changed = false;
	const next = thread.map((m) => {
		const f = byId.get(m.id);
		if (!f || m.fromUserId !== chat.currentUserId) return m;
		if ((f.deliveredAt && !m.deliveredAt) || (f.readAt && !m.readAt)) {
			changed = true;
			return { ...m, deliveredAt: m.deliveredAt ?? f.deliveredAt, readAt: m.readAt ?? f.readAt };
		}
		return m;
	});
	if (changed) chat.dmThreads = { ...chat.dmThreads, [userId]: next };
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

	// The page itself was rendered with fresh data, so the first time a stream opens there is
	// nothing to catch up on. Every later "open" follows a gap (a dropped stream, or the tab that
	// held it closing): DMs sent meanwhile never arrived, so the open thread is fetched again.
	let caughtUp = true;
	/** When this tab last got any chat event, its own or relayed from the tab holding the stream. */
	let lastHeard = Date.now();
	function handle(type: ChatEvent, data: unknown) {
		lastHeard = Date.now();
		switch (type) {
			case 'ping':
				return;
			case 'dm-receipt':
				applyReceipt(data as DmReceipt);
				return;
			case 'dm-thread': {
				const { userId, messages } = data as { userId: string; messages: DirectMessage[] };
				syncTicks(userId, messages);
				return;
			}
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
					notifyNewMessage(msg.userName, messagePreview(msg.message, msg.attachment), 'room');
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
					notifyNewMessage(msg.fromName, messagePreview(msg.message, msg.attachment), otherUserId);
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

	/**
	 * One round of `/api/chat/poll`, for when no stream delivers; what is new goes to `emit`.
	 */
	let polling = false;
	async function poll(emit: (type: ChatEvent, data: unknown) => void) {
		if (polling) return;
		polling = true;
		try {
			const res = await fetch('/api/chat/poll', { cache: 'no-store' });
			// The session ended elsewhere: hooks.server.ts redirected the request to /login.
			if (res.redirected && new URL(res.url).pathname === '/login') {
				window.location.href = res.url;
				return;
			}
			if (!res.ok) return;
			const body: { messages: ChatMessage[]; presence: OnlineUser[]; unread: { room: number; dm: Record<string, number> } } =
				await res.json();
			emit('presence', body.presence);
			for (const msg of body.messages) {
				if (!chat.roomMessages.some((m) => m.id === msg.id)) emit('message', msg);
			}
			// A DM shows up as a higher unread count than this tab knows of (or any unread in the
			// thread on screen, which is otherwise marked read at once): fetch the thread and pass
			// on the newest that many from that person.
			for (const [userId, count] of Object.entries(body.unread.dm)) {
				const fresh = count - (chat.openConversation === userId ? 0 : (chat.unreadDm[userId] ?? 0));
				if (fresh <= 0) continue;
				const thread = await fetch(`/api/chat/dm/${encodeURIComponent(userId)}`, { cache: 'no-store' });
				if (!thread.ok) continue;
				const { messages }: { messages: DirectMessage[] } = await thread.json();
				for (const msg of messages.filter((m) => m.fromUserId === userId).slice(-fresh)) emit('dm', msg);
			}
			// The thread on screen: its ticks, which no stream is pushing while this polls.
			const open = chat.openConversation;
			if (open && open !== 'room') {
				const thread = await fetch(`/api/chat/dm/${encodeURIComponent(open)}`, { cache: 'no-store' });
				if (thread.ok) emit('dm-thread', { userId: open, messages: ((await thread.json()) as { messages: DirectMessage[] }).messages });
			}
		} catch {
			// Offline for a moment — the next round tries again.
		} finally {
			polling = false;
		}
	}

	/**
	 * Keeps this tab fed with chat events: the server's event stream while it delivers, and
	 * `/api/chat/poll` every few seconds while it doesn't. A proxy in front of the app (IIS
	 * compression, say) can hold a stream's response back until it ends — the connection opens
	 * but no event ever arrives, and the badge and the open thread stayed as they were until a
	 * refresh. The server sends a ping every 20 s, so a stream that has said nothing for 8 s after
	 * connecting, or for 50 s since its last event, is given up for polling; the stream is tried
	 * again every 5 minutes. `relay` passes each event on to the other tabs.
	 */
	function connect(relay?: BroadcastChannel) {
		const emit = (type: ChatEvent, data: unknown) => {
			// Others first: a force-logout navigates this tab away.
			relay?.postMessage({ type, data });
			handle(type, data);
		};

		let source: EventSource | null = null;
		let openedAt = 0;
		let lastEvent = 0;
		let closedAt = 0;

		function open() {
			const es = new EventSource('/api/chat/events');
			source = es;
			openedAt = Date.now();
			lastEvent = 0;
			es.addEventListener('open', () => emit('open', null));
			es.addEventListener('ping', () => {
				lastEvent = Date.now();
				emit('ping', 0);
			});
			for (const type of STREAM_EVENTS) {
				es.addEventListener(type, (e) => {
					lastEvent = Date.now();
					emit(type, JSON.parse((e as MessageEvent).data));
				});
			}
		}

		open();
		setInterval(() => {
			const now = Date.now();
			if (source) {
				const silent = lastEvent ? now - lastEvent > 50_000 : now - openedAt > 8_000;
				if (!silent) return;
				source.close();
				source = null;
				closedAt = now;
			} else if (now - closedAt > 300_000) {
				open();
				return;
			}
			void poll(emit);
		}, 4_000);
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
		// That tab relays a ping every 20 s, or a poll result every few seconds. Chrome slows the
		// timers of a tab left in the background, though, so while this one is on screen and has
		// heard nothing for a while, it asks the server itself.
		const followerPoll = setInterval(() => {
			if (document.visibilityState === 'visible' && Date.now() - lastHeard > 25_000) void poll(handle);
		}, 4_000);
		return navigator.locks.request(name, () => {
			clearInterval(followerPoll);
			return lead();
		});
	});
}
