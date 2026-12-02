import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getDaftarPoReport, resolvePeriode } from '$lib/server/repositories/report-purchase';
import type { PageServerLoad } from './$types';

/**
 * Print Laporan — rpt_pur_cetak_PO2.mrt: every PO of `?periode=yyyy-mm` (else the saved month)
 * with its items. Outside the app layout so it prints on its own; under /purchase/report/daftar-po
 * so the same menu permission covers it.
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
	return { periode, printedAt, orders: await getDaftarPoReport(memberId, periode) };
};
