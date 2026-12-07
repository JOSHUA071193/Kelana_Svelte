import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { listPibPo } from '$lib/server/repositories/pib';
import type { RequestHandler } from './$types';

/** The form's P.O lookup (dropdown_po_belum_pib): foreign-currency P.O's with an LBM and no PIB yet. */
export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) error(401);
	return json(await listPibPo(await getMemberId(locals.user.username)));
};
