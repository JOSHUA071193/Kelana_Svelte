import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDivisions } from '$lib/server/services/divisions';
import { parseExportParams } from '$lib/server/services/paginate';

/** Every division matching the grid's search, filters and sort, for Export — see /master/customer/export. */
export const GET: RequestHandler = async ({ url }) => {
	return json((await getDivisions(parseExportParams(url))).rows);
};
