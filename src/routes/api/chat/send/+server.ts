import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { sendMessage } from '$lib/server/chat-hub';

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const body = await request.json().catch(() => null);
	const text = typeof body?.message === 'string' ? body.message.trim() : '';

	if (!text) throw error(400, 'Pesan tidak boleh kosong.');
	if (text.length > 1000) throw error(400, 'Pesan maksimal 1000 karakter.');

	const message = await sendMessage(user, text);
	return json({ success: true, message });
};
