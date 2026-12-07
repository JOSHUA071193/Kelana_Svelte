import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { parseExportParams } from '$lib/server/services/paginate';
import { getGlClosing } from '$lib/server/repositories/gl-closing';
import { listGlReport } from '$lib/server/repositories/report-gl';
import type { RequestHandler } from './$types';

/** The closing month's trial balance under the grid's search, filters and sort, for Export. */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const periode = (await getGlClosing(memberId))?.setting.periode;
	if (!periode) return json([]);
	const p = { tglStart: '', tglEnd: '', periode, accountNo: '', accountName: '' };
	return json((await listGlReport(memberId, 'trial', p, parseExportParams(url))).rows);
};
