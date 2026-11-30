import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { markConversationRead } from '$lib/server/chat-hub';

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const body = await request.json().catch(() => null);
	const conversation = typeof body?.conversation === 'string' ? body.conversation : '';
	if (!conversation) throw error(400, 'Percakapan tidak valid.');

	await markConversationRead(user.id, conversation);
	return json({ success: true });
};
