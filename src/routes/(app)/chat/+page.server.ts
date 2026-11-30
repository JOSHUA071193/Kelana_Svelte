import type { PageServerLoad } from './$types';
import { getChatContacts } from '$lib/server/chat-hub';

export const load: PageServerLoad = async ({ locals }) => {
	return {
		contacts: await getChatContacts(locals.user!.id)
	};
};
