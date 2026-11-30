import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDirectMessages } from '$lib/server/chat-hub';
import { getUserById } from '$lib/server/services/users';

export const GET: RequestHandler = async ({ locals, params }) => {
	const user = locals.user!;
	const other = await getUserById(params.userId);
	if (!other) throw error(404, 'User tidak ditemukan.');

	return json({ messages: await getDirectMessages(user.id, other.id) });
};
