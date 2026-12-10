import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { sendDirectMessage } from '$lib/server/chat-hub';
import { getUserById } from '$lib/server/services/users';

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const body = await request.json().catch(() => null);
	const toUserId = typeof body?.toUserId === 'string' ? body.toUserId : '';
	const text = typeof body?.message === 'string' ? body.message.trim() : '';

	if (!toUserId || toUserId === user.id) throw error(400, 'Penerima pesan tidak valid.');
	if (!(await getUserById(toUserId))) throw error(404, 'User tidak ditemukan.');
	if (!text) throw error(400, 'Pesan tidak boleh kosong.');
	if (text.length > 1000) throw error(400, 'Pesan maksimal 1000 karakter.');

	const message = await sendDirectMessage(user, toUserId, text);
	return json({ success: true, message });
};
