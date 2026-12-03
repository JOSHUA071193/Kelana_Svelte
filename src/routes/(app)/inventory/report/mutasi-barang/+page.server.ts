import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { isMonth } from '$lib/server/repositories/report-purchase';
import {
	getMutasiPilihan,
	getNamaGudang,
	listGudangBJ,
	listMutasi,
	listMutasiPrinsipal,
	saveMutasiPilihan
} from '$lib/server/repositories/report-inventory';
import type { Actions, PageServerLoad } from './$types';

/**
 * Report › Inventory › Mutasi Barang (COT ReportINV4 → ReportINV4_MutasiStok0): Cabang, the saved
 * month and warehouse (ReportINV4_MutasiStok1, "Pilih Data") and every product's opening stock,
 * IN, OUT and closing stock there (ReportINV4_MutasiStok2).
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const pilihan = await getMutasiPilihan(user);
	const empty = { rows: [], total: 0, page: 1, pageSize: 20, totalPages: 1, totals: { qtyAwal: 0, qtyMasuk: 0, qtyKeluar: 0, qtyAkhir: 0 } };
	const [member, gudang, namaGudang, result, prinsipal] = await Promise.all([
		getMemberInfo(memberId),
		listGudangBJ(memberId),
		pilihan.gudangId ? getNamaGudang(memberId, pilihan.gudangId) : Promise.resolve(''),
		pilihan.gudangId ? listMutasi(memberId, pilihan, parseTableParams(url, '', 20)) : Promise.resolve(empty),
		pilihan.gudangId ? listMutasiPrinsipal(memberId, pilihan) : Promise.resolve([] as string[])
	]);
	return { memberId, member, pilihan, namaGudang, gudang, result, prinsipal };
};

export const actions: Actions = {
	/** "Pilih Data" (ReportINV4_MutasiStok1 editForm1): month and warehouse, kept for the user. */
	pilih: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const form = await request.formData();
		const gudangId = String(form.get('gudangId') ?? '').trim();
		const periode = String(form.get('periode') ?? '');
		if (!isMonth(periode)) return fail(400, { error: 'Periode wajib diisi.' });
		if (!gudangId) return fail(400, { error: 'Gudang wajib dipilih.' });
		try {
			await saveMutasiPilihan(locals.user.username, { gudangId, periode });
		} catch (err) {
			console.error('[mutasi-barang pilih]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
		return { success: true };
	}
};
