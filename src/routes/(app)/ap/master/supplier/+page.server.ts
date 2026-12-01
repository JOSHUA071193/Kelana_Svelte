import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { countUnsynced, listApSupplier, syncApSupplier } from '$lib/server/repositories/ap-supplier';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const [member, result, unsynced] = await Promise.all([
		getMemberInfo(memberId),
		listApSupplier(memberId, parseTableParams(url, '', 20)),
		countUnsynced(memberId)
	]);
	return { memberId, member, result, unsynced };
};

export const actions: Actions = {
	/** "Sinchronisasi Data" — sp_check_mSupplier for the user's member. */
	sync: async ({ locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		if (!memberId) return fail(400, { error: 'Akun Anda belum terhubung ke Member.' });
		try {
			return { success: true, ...(await syncApSupplier(memberId)) };
		} catch (err) {
			console.error('[ap-supplier sync]', err);
			return fail(500, { error: 'Sinkronisasi gagal.' });
		}
	}
};
