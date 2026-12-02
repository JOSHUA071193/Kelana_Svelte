import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { closePo, getClosingPo, listClosingPo, listClosingPoLines } from '$lib/server/repositories/closing-po';
import type { Actions, PageServerLoad } from './$types';

/** Closing Purchase Order (COT Purchase26). `?po=` the P.O whose detail is open. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const [member, result] = await Promise.all([getMemberInfo(memberId), listClosingPo(memberId, user, parseTableParams(url, '', 10))]);
	const poParam = Number(url.searchParams.get('po'));
	const selected = Number.isSafeInteger(poParam) && poParam > 0 ? ((await getClosingPo(memberId, user, poParam)) ?? null) : null;
	const lines = selected ? await listClosingPoLines(memberId, Number(selected.id)) : [];
	return { memberId, member, result, poId: selected?.id ?? null, selected, lines };
};

export const actions: Actions = {
	/** "Closing P.O.". */
	close: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const form = await request.formData();
		const poId = Number(form.get('poId'));
		if (!Number.isSafeInteger(poId) || poId <= 0) return fail(400, { error: 'Data tidak valid.' });
		try {
			const memberId = await getMemberId(locals.user.username);
			return (await closePo(memberId, locals.user.username, poId)) ? { success: true } : fail(404, { error: 'P.O tidak ditemukan atau sudah ditutup.' });
		} catch (err) {
			console.error('[closing-po close]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	}
};
