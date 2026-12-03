import { error, fail } from '@sveltejs/kit';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { isMonth } from '$lib/server/repositories/report-purchase';
import { getClosingInfo, runClosingStok } from '$lib/server/repositories/closing-stok';
import type { Actions, PageServerLoad } from './$types';

/** Closing Stok Barang (COT Inventory27) — see $lib/server/repositories/closing-stok. */
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const [member, info] = await Promise.all([getMemberInfo(memberId), getClosingInfo(memberId, user)]);
	return { memberId, member, info };
};

export const actions: Actions = {
	/** "Closing Stok" (tClosingStok1 a100 with dialog_periode). */
	closing: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const user = locals.user.username;
		const memberId = await getMemberId(user);
		if (memberId === 0) return fail(400, { error: 'Akun belum terhubung ke Member.' });
		const periode = String((await request.formData()).get('periode') ?? '');
		if (!isMonth(periode)) return fail(400, { error: 'Periode wajib diisi.' });
		try {
			const r = await runClosingStok(memberId, user, periode);
			return r.ok ? { success: true, pesan: r.pesan } : fail(400, { error: r.pesan });
		} catch (err) {
			console.error('[closing-stok]', err);
			return fail(500, { error: 'Gagal Closing Stok Barang.' });
		}
	}
};
