import { error } from '@sveltejs/kit';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { getDashboard } from '$lib/server/repositories/dashboard';
import type { PageServerLoad } from './$types';

/** Dashboard — sales, delivery and purchasing at a glance for the user's Member. */
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const [dashboard, member] = await Promise.all([getDashboard(memberId), getMemberInfo(memberId)]);
	return { dashboard, member, memberId };
};
