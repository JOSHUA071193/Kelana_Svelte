import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { addPlan, isHari, listPlan, listSalesmanPlans, removePlan } from '$lib/server/repositories/rencana-kunjungan';
import type { Actions, PageServerLoad } from './$types';

const EMPTY = { rows: [], total: 0, page: 1, pageSize: 15, totalPages: 1 };

/**
 * Salesman → Rencana Kunjungan, picked with `?salesman=` (the first one when none). `?hari=2..7`
 * narrows the plan to one weekday; without it every day shows, as the old mRencanaKunjunganSalesman2.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const [member, salesmen] = await Promise.all([getMemberInfo(memberId), listSalesmanPlans(memberId)]);
	const salesmanId = salesmen.find((m) => m.salesmanId === url.searchParams.get('salesman'))?.salesmanId ?? salesmen[0]?.salesmanId ?? '';
	const h = Number(url.searchParams.get('hari'));
	const hari = isHari(h) ? h : null;
	const result = salesmanId ? await listPlan(memberId, salesmanId, hari, parseTableParams(url, 'rk_', 15)) : EMPTY;
	return { memberId, member, salesmen, salesmanId, hari, result };
};

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const memberId = await getMemberId(locals.user.username);
	return { form, memberId, str: (n: string) => String(form.get(n) ?? '').trim() };
}

export const actions: Actions = {
	/** "Proses Rencana" for the ticked customers on one day. */
	add: async ({ request, locals }) => {
		const c = await context(request, locals);
		const salesmanId = c.str('salesmanId');
		const hari = Number(c.str('hari'));
		const ids = [...new Set(c.form.getAll('customerId').map((v) => String(v).trim()).filter(Boolean))];
		if (!(await listSalesmanPlans(c.memberId)).some((m) => m.salesmanId === salesmanId)) return fail(400, { error: 'Salesman tidak valid.' });
		if (!isHari(hari)) return fail(400, { error: 'Hari kunjungan tidak valid.' });
		if (ids.length === 0) return fail(400, { error: 'Centang minimal satu customer.' });
		if (ids.length > 2000) return fail(400, { error: 'Terlalu banyak customer sekaligus.' });
		try {
			const added = await addPlan(c.memberId, salesmanId, hari, ids);
			return { success: true, added, skipped: ids.length - added };
		} catch (err) {
			console.error('[rencana-kunjungan add]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	},
	remove: async ({ request, locals }) => {
		const c = await context(request, locals);
		const id = Number(c.str('id'));
		if (!Number.isSafeInteger(id) || id <= 0) return fail(400, { error: 'Data tidak valid.' });
		try {
			if (!(await removePlan(c.memberId, id))) return fail(404, { error: 'Data tidak ditemukan.' });
			return { success: true };
		} catch (err) {
			console.error('[rencana-kunjungan remove]', err);
			return fail(500, { error: 'Gagal menghapus data.' });
		}
	}
};
