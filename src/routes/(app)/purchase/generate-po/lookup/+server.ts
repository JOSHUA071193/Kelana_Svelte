import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { listPoPink } from '$lib/server/repositories/purchase-order';
import type { RequestHandler } from './$types';

/** The form's "Reff P.O. Pink" lookup window (ddw_list_Purchase_PO_Pink). */
export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) error(401);
	return json(await listPoPink(await getMemberId(locals.user.username)));
};
