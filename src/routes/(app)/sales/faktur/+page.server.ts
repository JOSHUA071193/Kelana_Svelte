import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { getFaktur, isIsoDate, listFaktur, listFakturLines, resolveRange, saveRange } from '$lib/server/repositories/faktur-penjualan';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const range = await resolveRange(url, user);
	const [member, result] = await Promise.all([getMemberInfo(memberId), listFaktur(memberId, range.dari, range.sampai, parseTableParams(url, '', 10))]);
	const arParam = Number(url.searchParams.get('ar'));
	const selected = Number.isSafeInteger(arParam) && arParam > 0 ? await getFaktur(memberId, arParam) : undefined;
	const lines = selected ? await listFakturLines(memberId, arParam) : [];
	return { memberId, member, range, result, arId: selected?.id ?? null, selected: selected ?? null, lines };
};

export const actions: Actions = {
	/** "Get Data": the range, kept for the user like the old dialog did. */
	getData: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const form = await request.formData();
		const dari = String(form.get('dari') ?? '');
		const sampai = String(form.get('sampai') ?? '');
		if (!isIsoDate(dari) || !isIsoDate(sampai)) return fail(400, { error: 'Tanggal awal dan akhir wajib diisi.' });
		if (dari > sampai) return fail(400, { error: 'Tanggal awal tidak boleh setelah tanggal akhir.' });
		try {
			await saveRange(locals.user.username, dari, sampai);
		} catch (err) {
			console.error('[faktur getData]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
		return { success: true, dari, sampai };
	}
};
