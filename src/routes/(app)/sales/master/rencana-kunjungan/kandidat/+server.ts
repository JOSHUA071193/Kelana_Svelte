import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { isHari, listCandidates, listSalesmanPlans } from '$lib/server/repositories/rencana-kunjungan';
import type { RequestHandler } from './$types';

/** The "+ Hari …" popup's list: the salesman's MasterList customers not yet planned that day. */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const salesmanId = url.searchParams.get('salesman') ?? '';
	const hari = Number(url.searchParams.get('hari'));
	if (!isHari(hari)) error(400, 'Hari tidak valid.');
	if (!(await listSalesmanPlans(memberId)).some((m) => m.salesmanId === salesmanId)) error(400, 'Salesman tidak valid.');
	return json(await listCandidates(memberId, salesmanId, hari));
};
