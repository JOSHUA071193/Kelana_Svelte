import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { parseExportParams } from '$lib/server/services/paginate';
import { listMutasi } from '$lib/server/repositories/mutasi-pengeluaran';
import type { RequestHandler } from './$types';

/** Every transfer of the tab under the grid's search, filters and sort, for Export. */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab = url.searchParams.get('tab') === 'history' ? 'history' : 'mutasi';
	return json((await listMutasi(memberId, tab, parseExportParams(url))).rows);
};
