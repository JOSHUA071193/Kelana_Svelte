import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { isMonth, resolvePeriode, savePeriode } from '$lib/server/repositories/report-purchase';
import { getBarangMasuk, listBarangMasuk, listBarangMasukItems } from '$lib/server/repositories/report-inventory';
import type { Actions, PageServerLoad } from './$types';

/**
 * Report › Inventory › Laporan Barang Masuk (COT ReportINV1 → ReportINV1_LBM0): Cabang, the
 * month's receipts (ReportINV1_LBM1) and, in a popup, the picked receipt's items (ReportINV1_LBM2).
 * `?lbm=` the receipt whose detail is open; `?periode=yyyy-mm` the month, else the saved one.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const periode = await resolvePeriode(url, user);
	const [member, result] = await Promise.all([getMemberInfo(memberId), listBarangMasuk(memberId, periode, parseTableParams(url, '', 10))]);

	const asked = Number(url.searchParams.get('lbm'));
	const selected = Number.isSafeInteger(asked) && asked > 0 ? ((await getBarangMasuk(memberId, asked)) ?? null) : null;
	const items = selected ? await listBarangMasukItems(memberId, Number(selected.id)) : [];
	return { memberId, member, periode, result, selected, items, totalQty: items.reduce((t, i) => t + i.qty, 0) };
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
			console.error('[barang-masuk periode]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
		return { success: true, periode };
	}
};
