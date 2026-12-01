import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { listAvailable, listDivisi } from '$lib/server/repositories/masterlist';
import type { RequestHandler } from './$types';

/** The "+ CustomerList" popup's list: active customers not yet listed in the divisi. */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const divisiId = url.searchParams.get('divisi') ?? '';
	if (!(await listDivisi(memberId)).some((d) => d.value === divisiId)) error(400, 'Divisi tidak valid.');
	return json(await listAvailable(memberId, divisiId));
};
