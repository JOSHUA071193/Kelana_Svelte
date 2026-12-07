import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getPinkCetak } from '$lib/server/repositories/po-pink';
import type { PageServerLoad } from './$types';

/**
 * Cetak PO Pink / PO Putih (rpt_sales_CetakPO_Pink.mrt / _Putih.mrt): `?jenis=pink` lists the
 * quantity to import, `?jenis=putih` the part the warehouse supplies. Outside the app layout so it
 * prints on its own; under /sales/po-pink so the same menu permission covers it.
 */
export const load: PageServerLoad = async ({ params, url, locals }) => {
	if (!locals.user) error(401);
	const id = Number(params.id);
	if (!Number.isSafeInteger(id) || id <= 0) error(404, 'PO Pink tidak ditemukan.');
	const memberId = await getMemberId(locals.user.username);
	const po = await getPinkCetak(memberId, id);
	if (!po) error(404, 'PO Pink tidak ditemukan atau belum diproses.');
	return { po, jenis: url.searchParams.get('jenis') === 'putih' ? ('putih' as const) : ('pink' as const) };
};
