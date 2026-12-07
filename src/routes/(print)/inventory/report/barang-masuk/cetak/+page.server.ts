import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { resolvePeriode } from '$lib/server/repositories/report-purchase';
import { getBarangMasukReport } from '$lib/server/repositories/report-inventory';
import type { PageServerLoad } from './$types';

/**
 * Print Laporan — rpt_inv_daftar_LBM2.mrt: every receipt of `?periode=yyyy-mm` (else the saved
 * month) with its items. Outside the app layout so it prints on its own; under
 * /inventory/report/barang-masuk so the same menu permission covers it.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const periode = await resolvePeriode(url, locals.user.username);
	// The report's footer stamp, {0:dd MMM yyyy HH:mm} of the print time, in the office's zone.
	const p = Object.fromEntries(
		new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
			.formatToParts(new Date())
			.map((x) => [x.type, x.value])
	);
	const printedAt = `${p.day} ${p.month} ${p.year} ${p.hour}:${p.minute}`;
	return { periode, printedAt, receipts: await getBarangMasukReport(memberId, periode) };
};
