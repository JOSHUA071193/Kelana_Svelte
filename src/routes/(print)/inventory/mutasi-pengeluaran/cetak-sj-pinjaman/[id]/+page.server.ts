import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getMutasiCetak } from '$lib/server/repositories/mutasi-pengeluaran';
import type { PageServerLoad } from './$types';

/** Print SJ Pinjaman — rpt_inv_CetakSJ_Pinjaman.mrt for a processed Mutasi Pinjaman. Under /inventory/mutasi-pengeluaran so its menu permission covers it. */
export const load: PageServerLoad = async ({ params, locals }) => {
	if (!locals.user) error(401);
	const id = Number(params.id);
	if (!Number.isSafeInteger(id) || id <= 0) error(404, 'Mutasi tidak ditemukan.');
	const memberId = await getMemberId(locals.user.username);
	const mt = await getMutasiCetak(memberId, id);
	if (!mt || mt.jenisTransaksi !== 'M-PJM') error(404, 'Mutasi pinjaman tidak ditemukan atau belum diproses.');
	return { mt };
};
