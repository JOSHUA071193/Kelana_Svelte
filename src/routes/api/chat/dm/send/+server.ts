import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { sendDirectMessage } from '$lib/server/chat-hub';
import { readSendBody, sendWithFile } from '$lib/server/chat-send';
import { getUserById } from '$lib/server/services/users';

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const { text, toUserId, file } = await readSendBody(request);

	if (!toUserId || toUserId === user.id) throw error(400, 'Penerima pesan tidak valid.');
	if (!(await getUserById(toUserId))) throw error(404, 'User tidak ditemukan.');

	const message = await sendWithFile(user.id, toUserId, file, (attachment) => sendDirectMessage(user, toUserId, text, attachment));
	return json({ success: true, message });
};
