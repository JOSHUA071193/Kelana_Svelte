import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { deliverPending, getOnlineUsers, getRecentMessages, getUnreadSummary, touchPoller } from '$lib/server/chat-hub';

/**
 * The fallback for a tab whose event stream never delivers — a proxy or IIS compression that
 * holds the response back until it ends: the room's recent messages, who is online and the
 * unread counts, asked for every few seconds (see `chat-client.svelte.ts`).
 */
export const GET: RequestHandler = async ({ locals }) => {
	const user = locals.user!;
	touchPoller(user);
	void deliverPending(user.id).catch(() => {});
	const [messages, unread] = await Promise.all([getRecentMessages(), getUnreadSummary(user.id)]);
	return json({ messages, unread, presence: getOnlineUsers() }, { headers: { 'Cache-Control': 'no-store' } });
};
