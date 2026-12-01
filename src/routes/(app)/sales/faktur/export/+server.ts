import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { parseExportParams } from '$lib/server/services/paginate';
import { listFaktur, resolveRange } from '$lib/server/repositories/faktur-penjualan';
import type { RequestHandler } from './$types';

/** Every invoice under the grid's range, search, filters and sort, for Export. */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const range = await resolveRange(url, locals.user.username);
	return json((await listFaktur(memberId, range.dari, range.sampai, parseExportParams(url))).rows);
};
