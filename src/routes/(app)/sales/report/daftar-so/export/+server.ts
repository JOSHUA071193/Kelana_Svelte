import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { parseExportParams } from '$lib/server/services/paginate';
import { resolveRange } from '$lib/server/repositories/faktur-penjualan';
import { listDaftarSo } from '$lib/server/repositories/report-sales';
import type { RequestHandler } from './$types';

/** Every line under the grid's period, search, filters and sort, for Export. */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const range = await resolveRange(url, locals.user.username);
	return json((await listDaftarSo(memberId, range.dari, range.sampai, parseExportParams(url))).rows);
};
