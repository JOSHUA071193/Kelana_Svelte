import { error, fail } from '@sveltejs/kit';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { isMonth } from '$lib/server/repositories/report-purchase';
import { getKartuStok, saveKartuStokPilihan } from '$lib/server/repositories/report-inventory';
import type { Actions, PageServerLoad } from './$types';

/**
 * Report › Inventory › Kartu Stok Barang (COT ReportINV3 → ReportINV3_KartuBrg0): Cabang, the
 * picked product's opening stock in the picked warehouse and month (ReportINV3_KartuBrg1) and the
 * month's movements with a running balance (ReportINV3_KartuBrg2). The choice is the user's saved
 * one, set by "Pilih Data".
 */
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const [member, kartu] = await Promise.all([getMemberInfo(memberId), getKartuStok(memberId, user)]);
	return { memberId, member, ...kartu };
};

export const actions: Actions = {
	/** "Pilih Data" (dialog_kartu_stok): product, month and warehouse, kept for the user. */
	pilih: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const form = await request.formData();
		const idProduk = Number(form.get('idProduk'));
		const gudangId = String(form.get('gudangId') ?? '').trim();
		const periode = String(form.get('periode') ?? '');
		if (!Number.isSafeInteger(idProduk) || idProduk <= 0) return fail(400, { error: 'Produk wajib dipilih.' });
		if (!isMonth(periode)) return fail(400, { error: 'Periode wajib diisi.' });
		if (!gudangId) return fail(400, { error: 'Gudang wajib dipilih.' });
		try {
			await saveKartuStokPilihan(locals.user.username, { idProduk, gudangId, periode });
		} catch (err) {
			console.error('[kartu-stok pilih]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
		return { success: true };
	}
};
