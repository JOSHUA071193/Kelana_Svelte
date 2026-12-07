import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { listLbmPo, listLbmPoItems } from '$lib/server/repositories/penerimaan';
import type { RequestHandler } from './$types';

/**
 * The form's lookup windows:
 *   ?kind=po&prinsipal=   the prinsipal's P.O's with something left to receive (sp_retrieve_PurchaseOrder_LBM)
 *   ?kind=item&lbm=       the draft receipt's P.O lines still to be received (sp_retrieve_PurchaseOrder_LBM_Detail)
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const kind = url.searchParams.get('kind');
	if (kind === 'po') return json(await listLbmPo(memberId, url.searchParams.get('prinsipal') ?? ''));
	if (kind === 'item') {
		const lbmId = Number(url.searchParams.get('lbm'));
		if (!Number.isSafeInteger(lbmId) || lbmId <= 0) error(400, 'Penerimaan tidak valid.');
		return json(await listLbmPoItems(memberId, lbmId));
	}
	error(400, 'Lookup tidak dikenal.');
};
