import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getGlPilihan } from '$lib/server/repositories/report-gl';
import { listMobileAktivitasCetak } from '$lib/server/repositories/mobile-aktivitas';
import type { AktivitasTipe } from '$lib/types/mobile-aktivitas';
import type { PageServerLoad } from './$types';

const TIPE: Record<string, AktivitasTipe> = { visit: 'Visit', call: 'Call' };

/** rpt_mobile_aktivitas (visit) / rpt_mobile_aktivitas2 (call) over the saved range. */
export const load: PageServerLoad = async ({ params, locals }) => {
	if (!locals.user) error(401);
	const tipe = TIPE[params.tipe];
	if (!tipe) error(404, 'Laporan tidak dikenal.');
	const memberId = await getMemberId(locals.user.username);
	const p = await getGlPilihan(memberId, locals.user.username);
	const pilihan = { tglStart: p.tglStart, tglEnd: p.tglEnd };
	return { tipe, pilihan, rows: await listMobileAktivitasCetak(memberId, tipe, pilihan) };
};
