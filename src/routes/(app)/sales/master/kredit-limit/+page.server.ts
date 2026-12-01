import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { listKreditLimit, listPrinsipalKL, refreshKL, updateKL } from '$lib/server/repositories/kredit-limit';
import type { Actions, PageServerLoad } from './$types';

const EMPTY = { rows: [], total: 0, page: 1, pageSize: 15, totalPages: 1, sumKreditLimit: 0, sumTotalKreditLimit: 0 };

/** Prinsipal → Kredit Limit, picked with `?prinsipal=` (the first one when none, like autoHighlightFirstRow). */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const [member, prinsipal] = await Promise.all([getMemberInfo(memberId), listPrinsipalKL(memberId)]);
	const prinsipalId = prinsipal.find((p) => p.prinsipalId === url.searchParams.get('prinsipal'))?.prinsipalId ?? prinsipal[0]?.prinsipalId ?? '';
	const result = prinsipalId ? await listKreditLimit(memberId, prinsipalId, parseTableParams(url, 'kl_', 15)) : EMPTY;
	return { memberId, member, prinsipal, prinsipalId, result };
};

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const memberId = await getMemberId(locals.user.username);
	const prinsipalId = String(form.get('prinsipalId') ?? '').trim();
	const valid = (await listPrinsipalKL(memberId)).some((p) => p.prinsipalId === prinsipalId);
	return { form, memberId, prinsipalId, valid, actor: locals.user.username };
}

export const actions: Actions = {
	/** The old Edit on the Kredit Limit grid: "KL Rp." only. */
	save: async ({ request, locals }) => {
		const c = await context(request, locals);
		if (!c.valid) return fail(400, { error: 'Prinsipal tidak valid.' });
		const id = Number(c.form.get('id'));
		if (!Number.isSafeInteger(id) || id <= 0) return fail(400, { error: 'Data tidak valid.' });
		const raw = String(c.form.get('kreditLimit') ?? '').trim();
		const amount = raw === '' ? 0 : Number(raw);
		if (!Number.isFinite(amount) || amount < 0) return fail(400, { error: 'KL Rp. harus angka 0 atau lebih.' });
		if (amount > 9_999_999_999_999_999.99) return fail(400, { error: 'KL Rp. terlalu besar.' });
		try {
			if (!(await updateKL(c.memberId, c.prinsipalId, id, Math.round(amount * 100) / 100, c.actor))) {
				return fail(404, { error: 'Data tidak ditemukan.' });
			}
			return { success: true };
		} catch (err) {
			console.error('[kredit-limit save]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	},
	/** "Refresh Kredit Limit" for one principal. */
	refresh: async ({ request, locals }) => {
		const c = await context(request, locals);
		if (!c.valid) return fail(400, { error: 'Prinsipal tidak valid.' });
		try {
			return { success: true, added: await refreshKL(c.memberId, c.prinsipalId, c.actor) };
		} catch (err) {
			console.error('[kredit-limit refresh]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	}
};
