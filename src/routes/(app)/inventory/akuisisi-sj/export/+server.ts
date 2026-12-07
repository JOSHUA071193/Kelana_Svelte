import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { parseExportParams } from '$lib/server/services/paginate';
import { listAkuisisi } from '$lib/server/repositories/akuisisi-sj';
import type { RequestHandler } from './$types';

/** Every pending note under the grid's search, filters and sort, for Export. */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	return json((await listAkuisisi(memberId, parseExportParams(url))).rows);
};
