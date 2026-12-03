import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getKartuStok } from '$lib/server/repositories/report-inventory';
import type { PageServerLoad } from './$types';

/**
 * Print Laporan — rpt_inv_KartuStok.mrt for the user's saved product, warehouse and month. Outside
 * the app layout so it prints on its own; under /inventory/report/kartu-stok so the same menu
 * permission covers it.
 */
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const kartu = await getKartuStok(memberId, locals.user.username);
	if (!kartu.head) error(404, 'Pilih produk dan gudang dulu di Kartu Stok Barang.');
	return kartu;
};
