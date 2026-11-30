import type { ChatContact, ChatMessage, DirectMessage, OnlineUser } from '$lib/types';
import { listUsers } from './repositories/users';
import { listDivisions } from './repositories/divisions';
import {
	getDirectMessages as getDirectMessagesFromDb,
	getRecentMessages as getRecentMessagesFromDb,
	getUnreadSummary as getUnreadSummaryFromDb,
	insertDirectMessage,
	insertMessage,
	markConversationRead as markConversationReadInDb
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

const subscribers: Subscriber[] = [];
const encoder = new TextEncoder();

function sseEvent(event: string, data: unknown): Uint8Array {
	return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function getRecentMessages(): Promise<ChatMessage[]> {
	return getRecentMessagesFromDb();
}

export function getOnlineUsers(): OnlineUser[] {
	const seen = new Map<string, OnlineUser>();
	for (const sub of subscribers) {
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
	text: string
): Promise<ChatMessage> {
	const message = await insertMessage(user, text);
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
	text: string
): Promise<DirectMessage> {
	const message = await insertDirectMessage(from, toUserId, text);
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
	await markConversationReadInDb(userId, conversationKey);
}

/** Room + per-DM-contact unread counts for `userId`. */
export async function getUnreadSummary(
	userId: string
): Promise<{ room: number; dm: Record<string, number> }> {
	return getUnreadSummaryFromDb(userId);
}
