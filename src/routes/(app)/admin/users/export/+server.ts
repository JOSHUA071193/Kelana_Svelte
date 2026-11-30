import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getUsers } from '$lib/server/services/users';
import { parseExportParams } from '$lib/server/services/paginate';

/** Every user matching the grid's search, filters and sort, for Export — see /master/customer/export. */
export const GET: RequestHandler = async ({ url }) => {
	return json((await getUsers(parseExportParams(url))).rows);
};
