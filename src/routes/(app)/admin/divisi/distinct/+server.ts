import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDivisionDistinct } from '$lib/server/services/divisions';
import { parseTableParams } from '$lib/server/services/paginate';

/**
 * Distinct values of one division-grid column, for its filter checklist.
 * Under /admin/divisi rather than /api so the route permission check applies — see /master/customer/distinct.
 */
export const GET: RequestHandler = async ({ url }) => {
	const column = url.searchParams.get('column') ?? '';
	const q = url.searchParams.get('q') ?? '';
	return json(await getDivisionDistinct(parseTableParams(url), column, q));
};
