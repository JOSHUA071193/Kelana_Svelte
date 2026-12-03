import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getMutasiPilihan, getNamaGudang, listMutasiReport } from '$lib/server/repositories/report-inventory';
import type { PageServerLoad } from './$types';

/**
 * Print Laporan — rpt_inv_MutasiSaldo.mrt for the user's saved month and warehouse. `?prinsipal=`
 * is its "Nama Prinsipal" prompt; without it, "Semua Prinsipal". Under
 * /inventory/report/mutasi-barang so the same menu permission covers it.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const pilihan = await getMutasiPilihan(locals.user.username);
	if (!pilihan.gudangId) error(404, 'Pilih periode dan gudang dulu di Mutasi Barang.');
	const prinsipal = url.searchParams.get('prinsipal');
	const [namaGudang, rows] = await Promise.all([getNamaGudang(memberId, pilihan.gudangId), listMutasiReport(memberId, pilihan, prinsipal)]);
	return { pilihan, namaGudang, rows };
};
