import type { ChatAttachment, ChatContact, ChatMessage, DirectMessage, DmReceipt, OnlineUser } from '$lib/types';
import { listUsers } from './repositories/users';
import { listDivisions } from './repositories/divisions';
import {
	getDirectMessages as getDirectMessagesFromDb,
	getRecentMessages as getRecentMessagesFromDb,
	getUnreadSummary as getUnreadSummaryFromDb,
	insertDirectMessage,
	insertMessage,
	markConversationRead as markConversationReadInDb,
	markDelivered
} from './repositories/chat';

/**
 * SSE pub/sub hub. Message history, DMs, and read state live in SQL Server (see
 * `repositories/chat.ts`) so they survive an app-pool recycle or redeploy — only presence
 * and the live connections themselves stay here in memory, since "who is online right now"
 * is meaningless to persist across a restart anyway.
 */

/** The bits of a user the chat UI shows for presence — captured from the session at subscribe time. */
type PresenceUser = Pick<OnlineUser, 'id' | 'name' | 'avatarColor' | 'avatarUrl' | 'divisionName'>;

interface Subscriber {
	user: PresenceUser;
	controller: ReadableStreamDefaultController<Uint8Array>;
}

/**
 * Kept on `globalThis`, not as a plain module variable: in `vite dev` every edit to a server file
 * this module imports re-runs it with a fresh, empty list, while the tabs already connected stay
 * registered in the old one — the two halves then see each other as offline and never get each
 * other's messages until a reload. One list per process, whichever copy of the module asks.
 */
const hub = ((
	globalThis as {
		__kelanaChatHub?: {
			subscribers: Subscriber[];
			pollers?: Map<string, { user: PresenceUser; at: number }>;
			heartbeat?: ReturnType<typeof setInterval>;
		};
	}
).__kelanaChatHub ??= { subscribers: [] });
const subscribers = hub.subscribers;
/**
 * Tabs whose stream never delivers (a proxy that buffers it) ask `/api/chat/poll` every few
 * seconds instead; they count as online while they keep asking.
 */
const pollers = (hub.pollers ??= new Map());
const POLLER_TTL = 20_000;
const encoder = new TextEncoder();

/**
 * A ping every 20 s on every stream. An idle SSE connection is what proxies (IIS, a
 * corporate gateway) buffer or silently drop; the ping keeps bytes flowing, and a stream whose
 * client is gone throws here and is dropped, so presence doesn't keep showing a closed tab.
 */
// A named event rather than an SSE comment, so the browser can tell a live stream from a stuck one.
const PING = encoder.encode('event: ping\ndata: 0\n\n');
if (!hub.heartbeat) {
	hub.heartbeat = setInterval(() => {
		let dropped = false;
		for (let i = subscribers.length - 1; i >= 0; i--) {
			try {
				subscribers[i].controller.enqueue(PING);
			} catch {
				subscribers.splice(i, 1);
				dropped = true;
			}
		}
		if (dropped) broadcast('presence', getOnlineUsers());
	}, 20_000);
	// Never the reason the process stays alive.
	hub.heartbeat.unref?.();
}

function sseEvent(event: string, data: unknown): Uint8Array {
	return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function getRecentMessages(): Promise<ChatMessage[]> {
	return getRecentMessagesFromDb();
}

export function getOnlineUsers(): OnlineUser[] {
	const seen = new Map<string, OnlineUser>();
	const now = Date.now();
	for (const [id, p] of pollers) if (now - p.at > POLLER_TTL) pollers.delete(id);
	for (const sub of [...subscribers, ...pollers.values()]) {
		if (seen.has(sub.user.id)) continue;
		seen.set(sub.user.id, {
			id: sub.user.id,
			name: sub.user.name,
			avatarColor: sub.user.avatarColor,
			avatarUrl: sub.user.avatarUrl,
			divisionName: sub.user.divisionName
		});
	}
	return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function broadcast(event: string, data: unknown) {
	const payload = sseEvent(event, data);
	for (const sub of subscribers) {
		try {
			sub.controller.enqueue(payload);
		} catch {
			// Controller already closed; its own `cancel()` will remove it from `subscribers`.
		}
	}
}

function broadcastToUsers(userIds: string[], event: string, data: unknown) {
	const targets = new Set(userIds);
	const payload = sseEvent(event, data);
	for (const sub of subscribers) {
		if (!targets.has(sub.user.id)) continue;
		try {
			sub.controller.enqueue(payload);
		} catch {
			// Controller already closed; its own `cancel()` will remove it from `subscribers`.
		}
	}
}

/** A polling tab checked in: keep its user online for the next `POLLER_TTL`. */
export function touchPoller(user: PresenceUser) {
	pollers.set(user.id, { user, at: Date.now() });
}

export function addSubscriber(
	user: PresenceUser,
	controller: ReadableStreamDefaultController<Uint8Array>
) {
	subscribers.push({ user, controller });
	broadcast('presence', getOnlineUsers());
}

export function removeSubscriber(controller: ReadableStreamDefaultController<Uint8Array>) {
	const index = subscribers.findIndex((s) => s.controller === controller);
	if (index !== -1) subscribers.splice(index, 1);
	broadcast('presence', getOnlineUsers());
}

export async function sendMessage(
	user: { id: string; name: string; avatarColor: string; avatarUrl?: string },
	text: string,
	attachment?: ChatAttachment
): Promise<ChatMessage> {
	const message = await insertMessage(user, text, attachment);
	broadcast('message', message);
	return message;
}

/** Everyone the given user can start a private chat with — every other active user, online or not. */
export async function getChatContacts(currentUserId: string): Promise<ChatContact[]> {
	const [users, divisions] = await Promise.all([listUsers(), listDivisions()]);
	const divisionName = new Map(divisions.map((d) => [d.id, d.name]));

	return users
		.filter((u) => u.id !== currentUserId && u.status === 'active')
		.map((u) => ({
			id: u.id,
			name: u.name,
			avatarColor: u.avatarColor,
			avatarUrl: u.avatarUrl,
			divisionName: u.divisionId ? divisionName.get(u.divisionId) : undefined
		}))
		.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getDirectMessages(userIdA: string, userIdB: string): Promise<DirectMessage[]> {
	return getDirectMessagesFromDb(userIdA, userIdB);
}

export async function sendDirectMessage(
	from: { id: string; name: string; avatarColor: string; avatarUrl?: string },
	toUserId: string,
	text: string,
	attachment?: ChatAttachment
): Promise<DirectMessage> {
	const message = await insertDirectMessage(from, toUserId, text, attachment);
	// Recipient has the app open: it reaches them with this broadcast, so it is delivered now.
	if (isOnline(toUserId)) {
		const [delivered] = await markDelivered(toUserId, message.id);
		if (delivered) message.deliveredAt = delivered.deliveredAt;
	}
	broadcastToUsers([from.id, toUserId], 'dm', message);
	return message;
}

/**
 * Pushes an immediate sign-out to every open tab a user has, the moment their account logs
 * in somewhere else — reusing this same SSE channel rather than building a second one. The
 * new login's device and IP travel with the push so the tab that gets signed out can say
 * exactly what happened, rather than a generic "maybe somewhere else" — the whole reason
 * this notifies live instead of just letting `hooks.server.ts`'s passive check catch it on
 * next navigation is to be specific while the information is still fresh.
 */
export function notifyForceLogout(userId: string, newLogin: { device: string; ip: string | null }) {
	broadcastToUsers([userId], 'force-logout', newLogin);
}

export async function markConversationRead(userId: string, conversationKey: string): Promise<void> {
	const at = await markConversationReadInDb(userId, conversationKey);
	// Opening a private conversation turns the other person's ticks blue.
	if (conversationKey !== 'room') {
		const receipt: DmReceipt = { kind: 'read', by: userId, at };
		broadcastToUsers([conversationKey], 'dm-receipt', receipt);
	}
}

/**
 * The user's app is open again (a stream connected, or a poll came in): every private message
 * still waiting for them is now delivered, and each sender is told which of theirs.
 */
export async function deliverPending(userId: string): Promise<void> {
	const rows = await markDelivered(userId);
	const bySender = new Map<string, string[]>();
	for (const row of rows) bySender.set(row.fromUserId, [...(bySender.get(row.fromUserId) ?? []), row.id]);
	for (const [senderId, ids] of bySender) {
		const receipt: DmReceipt = { kind: 'delivered', ids, at: rows[0].deliveredAt };
		broadcastToUsers([senderId], 'dm-receipt', receipt);
	}
}

function isOnline(userId: string): boolean {
	return getOnlineUsers().some((u) => u.id === userId);
}

/** Room + per-DM-contact unread counts for `userId`. */
export async function getUnreadSummary(
	userId: string
): Promise<{ room: number; dm: Record<string, number> }> {
	return getUnreadSummaryFromDb(userId);
}
