import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getKartuStokLookups } from '$lib/server/repositories/report-inventory';
import type { RequestHandler } from './$types';

/** "Pilih Data"'s lookups: prinsipal, the member's products and its finished-goods warehouses. */
export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) error(401);
	return json(await getKartuStokLookups(await getMemberId(locals.user.username)));
};
