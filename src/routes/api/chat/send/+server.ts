import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { sendMessage } from '$lib/server/chat-hub';
import { readSendBody, sendWithFile } from '$lib/server/chat-send';

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const { text, file } = await readSendBody(request);
	const message = await sendWithFile(user.id, null, file, (attachment) => sendMessage(user, text, attachment));
	return json({ success: true, message });
};
