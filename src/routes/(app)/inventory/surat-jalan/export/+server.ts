import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { parseExportParams } from '$lib/server/services/paginate';
import { resolveRange } from '$lib/server/repositories/faktur-penjualan';
import { listSuratJalan } from '$lib/server/repositories/surat-jalan';
import { SJ_TABS, type SjTab } from '$lib/types/surat-jalan';
import type { RequestHandler } from './$types';

/** Every note of the tab under the grid's range, search, filters and sort, for Export. */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const t = url.searchParams.get('tab');
	const tab: SjTab = SJ_TABS.some((x) => x.id === t) ? (t as SjTab) : 'sj';
	const range = await resolveRange(url, locals.user.username);
	return json((await listSuratJalan(memberId, tab, range.dari, range.sampai, parseExportParams(url))).rows);
};
