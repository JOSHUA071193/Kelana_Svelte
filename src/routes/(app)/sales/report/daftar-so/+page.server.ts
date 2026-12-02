import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { isIsoDate, resolveRange, saveRange } from '$lib/server/repositories/faktur-penjualan';
import { listDaftarSo } from '$lib/server/repositories/report-sales';
import type { Actions, PageServerLoad } from './$types';

/**
 * Report › Sales › Daftar Sales Order (COT ReportSales1). The old page was only a "Retrieve"
 * button (period dialog → rpt_sales_daftar_SO.mrt); here the lines also show in a grid, and
 * Print Laporan opens the report laid out like the .mrt. The period is the one kept in
 * aspnet_Users_Parameters (TglStart / TglEnd), shared with the old app.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const range = await resolveRange(url, user);
	const [member, result] = await Promise.all([getMemberInfo(memberId), listDaftarSo(memberId, range.dari, range.sampai, parseTableParams(url, '', 20))]);
	return { memberId, member, range, result };
};

export const actions: Actions = {
	/** "Retrieve": the period, kept for the user like the old dialog did. */
	retrieve: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const form = await request.formData();
		const dari = String(form.get('dari') ?? '');
		const sampai = String(form.get('sampai') ?? '');
		if (!isIsoDate(dari) || !isIsoDate(sampai)) return fail(400, { error: 'Tanggal awal dan akhir wajib diisi.' });
		if (dari > sampai) return fail(400, { error: 'Tanggal awal tidak boleh setelah tanggal akhir.' });
		try {
			await saveRange(locals.user.username, dari, sampai);
		} catch (err) {
			console.error('[daftar-so retrieve]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
		return { success: true, dari, sampai };
	}
};
