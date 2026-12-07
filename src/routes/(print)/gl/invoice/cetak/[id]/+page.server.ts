import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getGlInvoiceCetak } from '$lib/server/repositories/gl-invoice';
import type { PageServerLoad } from './$types';

/** Cetak Invoice (rpt_fin_CetakInvoice.mrt) of a processed invoice; under /gl/invoice for its menu permission. */
export const load: PageServerLoad = async ({ params, locals }) => {
	if (!locals.user) error(401);
	const arId = Number(params.id);
	if (!Number.isSafeInteger(arId) || arId <= 0) error(404, 'Invoice tidak ditemukan.');
	const memberId = await getMemberId(locals.user.username);
	const inv = await getGlInvoiceCetak(memberId, arId);
	if (!inv) error(404, 'Invoice tidak ditemukan atau belum diproses.');
	return { inv };
};
