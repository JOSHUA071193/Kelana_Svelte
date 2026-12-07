import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getKwCetak } from '$lib/server/repositories/kwitansi';
import type { PageServerLoad } from './$types';

/**
 * Cetak Kwitansi (rpt_kwi_cetak.mrt): `?form=1` with the member's NPWP and bank account, `?form=2`
 * without. Outside the app layout so it prints on its own; the path stays under /sales/kwitansi so
 * the same menu permission covers it.
 */
export const load: PageServerLoad = async ({ params, url, locals }) => {
	if (!locals.user) error(401);
	const kwId = Number(params.id);
	if (!Number.isSafeInteger(kwId) || kwId <= 0) error(404, 'Kwitansi tidak ditemukan.');
	const memberId = await getMemberId(locals.user.username);
	const kw = await getKwCetak(memberId, kwId);
	if (!kw) error(404, 'Kwitansi tidak ditemukan atau belum diproses.');
	return { kw, form: url.searchParams.get('form') === '2' ? 2 : 1 };
};
