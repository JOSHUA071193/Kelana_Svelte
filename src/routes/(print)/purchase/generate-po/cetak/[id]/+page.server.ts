import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getPoPrint } from '$lib/server/repositories/purchase-order';
import type { PageServerLoad } from './$types';

/**
 * History's "Print PO" — rpt_pur_cetak_PO.mrt for one processed P.O of the user. Outside the app
 * layout so it prints on its own; under /purchase/generate-po so the same menu permission covers it.
 */
export const load: PageServerLoad = async ({ params, locals }) => {
	if (!locals.user) error(401);
	const poId = Number(params.id);
	if (!Number.isSafeInteger(poId) || poId <= 0) error(404, 'Purchase order tidak ditemukan.');
	const po = await getPoPrint(await getMemberId(locals.user.username), locals.user.username, poId);
	if (!po) error(404, 'Purchase order tidak ditemukan atau belum diproses.');
	return { po };
};
