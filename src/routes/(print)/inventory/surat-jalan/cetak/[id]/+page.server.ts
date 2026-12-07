import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getSjCetak } from '$lib/server/repositories/surat-jalan';
import type { PageServerLoad } from './$types';

/** Cetak SJ — rpt_inv_CetakSJ.mrt for one of the member's delivery notes. Under /inventory/surat-jalan so its menu permission covers it. */
export const load: PageServerLoad = async ({ params, locals }) => {
	if (!locals.user) error(401);
	const sjId = Number(params.id);
	if (!Number.isSafeInteger(sjId) || sjId <= 0) error(404, 'Surat jalan tidak ditemukan.');
	const memberId = await getMemberId(locals.user.username);
	const sj = await getSjCetak(memberId, sjId);
	if (!sj) error(404, 'Surat jalan tidak ditemukan.');
	return { sj };
};
