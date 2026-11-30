import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getUserDistinct } from '$lib/server/services/users';
import { parseTableParams } from '$lib/server/services/paginate';

/**
 * Distinct values of one user-grid column, for its filter checklist.
 * Under /admin/users rather than /api so the route permission check applies — see /master/customer/distinct.
 */
export const GET: RequestHandler = async ({ url }) => {
	const column = url.searchParams.get('column') ?? '';
	const q = url.searchParams.get('q') ?? '';
	return json(await getUserDistinct(parseTableParams(url), column, q));
};
