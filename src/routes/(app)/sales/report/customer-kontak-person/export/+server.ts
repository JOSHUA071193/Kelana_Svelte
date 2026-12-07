import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { parseExportParams } from '$lib/server/services/paginate';
import { listKontakPerson, listKontakPersonSalesman } from '$lib/server/repositories/report-kontak-person';
import type { RequestHandler } from './$types';

/** Every row under the grid's salesman, search, filters and sort, for Export. */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const asked = url.searchParams.get('salesman') ?? '';
	const salesman = (await listKontakPersonSalesman(memberId)).some((x) => x.id === asked) ? asked : '';
	return json((await listKontakPerson(memberId, salesman, parseExportParams(url))).rows);
};
