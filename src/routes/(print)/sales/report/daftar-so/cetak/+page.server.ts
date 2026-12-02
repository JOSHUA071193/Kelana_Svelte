import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { resolveRange } from '$lib/server/repositories/faktur-penjualan';
import { getDaftarSoReport } from '$lib/server/repositories/report-sales';
import type { PageServerLoad } from './$types';

/**
 * Print Laporan — rpt_sales_daftar_SO.mrt for `?dari=&sampai=` (else the saved period). Outside
 * the app layout so it prints on its own; under /sales/report/daftar-so so the same menu
 * permission covers it.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const range = await resolveRange(url, locals.user.username);
	return { range, orders: await getDaftarSoReport(memberId, range.dari, range.sampai) };
};
