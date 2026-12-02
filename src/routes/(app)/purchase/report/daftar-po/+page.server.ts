import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { getDaftarPo, isMonth, listDaftarPo, listDaftarPoItems, resolvePeriode, savePeriode, sumQty } from '$lib/server/repositories/report-purchase';
import type { Actions, PageServerLoad } from './$types';

/**
 * Report › Purchase › Daftar Purchase Order (COT ReportPUR1 → ReportPUR0): Cabang, the month's
 * POs (ReportPUR2, 10 a page, the first row picked like autoSelectFirstRow) and the picked PO's
 * items (ReportPUR3). `?po=` picks the PO; `?periode=yyyy-mm` the month, else the saved one.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const periode = await resolvePeriode(url, user);
	const [member, result] = await Promise.all([getMemberInfo(memberId), listDaftarPo(memberId, periode, parseTableParams(url, '', 10))]);

	const asked = Number(url.searchParams.get('po'));
	const selected = (Number.isSafeInteger(asked) && asked > 0 ? await getDaftarPo(memberId, asked) : null) ?? result.rows[0] ?? null;
	const items = selected ? await listDaftarPoItems(memberId, Number(selected.id)) : [];
	return { memberId, member, periode, result, selected, items, itemTotals: sumQty(items) };
};

export const actions: Actions = {
	/** "Pilih Periode" (dialog_periode): the month, kept for the user like the old action did. */
	periode: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const periode = String((await request.formData()).get('periode') ?? '');
		if (!isMonth(periode)) return fail(400, { error: 'Periode wajib diisi.' });
		try {
			await savePeriode(locals.user.username, periode);
		} catch (err) {
			console.error('[daftar-po periode]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
		return { success: true, periode };
	}
};
