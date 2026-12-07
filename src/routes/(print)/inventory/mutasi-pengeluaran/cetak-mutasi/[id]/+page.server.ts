import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getMutasiCetak } from '$lib/server/repositories/mutasi-pengeluaran';
import type { PageServerLoad } from './$types';

/** Print Mutasi — rpt_inv_form_MutasiInOut.mrt for a processed Mutasi Barang. Under /inventory/mutasi-pengeluaran so its menu permission covers it. */
export const load: PageServerLoad = async ({ params, locals }) => {
	if (!locals.user) error(401);
	const id = Number(params.id);
	if (!Number.isSafeInteger(id) || id <= 0) error(404, 'Mutasi tidak ditemukan.');
	const memberId = await getMemberId(locals.user.username);
	const mt = await getMutasiCetak(memberId, id);
	if (!mt || mt.jenisTransaksi !== 'M-BRG') error(404, 'Mutasi barang tidak ditemukan atau belum diproses.');
	return { mt };
};
