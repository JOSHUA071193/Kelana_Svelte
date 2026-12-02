import { error, json } from '@sveltejs/kit';
import { parseExportParams } from '$lib/server/services/paginate';
import { getMemberId } from '$lib/server/member';
import { listDaftarPo, resolvePeriode } from '$lib/server/repositories/report-purchase';
import type { RequestHandler } from './$types';

/** Every PO of the month under the grid's search, filters and sort, for Export. */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const periode = await resolvePeriode(url, locals.user.username);
	return json((await listDaftarPo(memberId, periode, parseExportParams(url))).rows);
};
