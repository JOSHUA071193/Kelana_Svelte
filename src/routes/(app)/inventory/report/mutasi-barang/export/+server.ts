import { error, json } from '@sveltejs/kit';
import { parseExportParams } from '$lib/server/services/paginate';
import { getMemberId } from '$lib/server/member';
import { getMutasiPilihan, listMutasi } from '$lib/server/repositories/report-inventory';
import type { RequestHandler } from './$types';

/** Every row under the grid's search, filters and sort, for Export. */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const pilihan = await getMutasiPilihan(locals.user.username);
	if (!pilihan.gudangId) return json([]);
	return json((await listMutasi(memberId, pilihan, parseExportParams(url))).rows);
};
