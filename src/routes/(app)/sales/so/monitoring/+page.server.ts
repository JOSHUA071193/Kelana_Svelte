import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { getSo, listSo, listSoLines, lostOrderLine, lostOrderSo, prosesSo } from '$lib/server/repositories/sales-order';
import type { Actions, PageServerLoad } from './$types';

/**
 * Monitoring Proses Sales Order (COT Sales219, tSalesOrderMonitoring1/2): the orders the Surat
 * Jalan process held back (StatusProses 2–7), for every user of the member. `?so=` the order whose
 * lines show below the grid and in its Review window.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const [member, result] = await Promise.all([getMemberInfo(memberId), listSo(memberId, user, 'monitoring', parseTableParams(url, '', 15))]);
	const soParam = Number(url.searchParams.get('so'));
	const selected = Number.isSafeInteger(soParam) && soParam > 0 ? await getSo(memberId, user, 'monitoring', soParam) : undefined;
	const lines = selected ? await listSoLines(memberId, soParam) : [];
	return { memberId, member, result, soId: selected?.id ?? null, selected: selected ?? null, lines };
};

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const id = (k: string) => {
		const v = Number(form.get(k));
		return Number.isSafeInteger(v) && v > 0 ? v : null;
	};
	return { user: locals.user.username, memberId: await getMemberId(locals.user.username), soId: id('soId'), lineId: id('lineId'), form };
}

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[monitoring-so ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Sales order tidak ditemukan atau sudah tidak di monitoring.';

export const actions: Actions = {
	/** "Reproses Surat Jalan" — exec sp_Approved_SalesOrder again. */
	reproses: async ({ request, locals }) => {
		const c = await context(request, locals);
		if (!c.soId) return fail(400, { error: 'Data tidak valid.' });
		return run('reproses', async () => {
			const r = await prosesSo(c.memberId, c.user, c.soId!, 'monitoring');
			return r.ok ? { success: true, orderId: r.orderId } : fail(400, { error: r.error });
		});
	},
	/** "Lost Order" on the order. */
	lostOrder: async ({ request, locals }) => {
		const c = await context(request, locals);
		if (!c.soId) return fail(400, { error: 'Data tidak valid.' });
		return run('lost order', async () => ((await lostOrderSo(c.memberId, c.user, c.soId!)) ? { success: true } : fail(404, { error: GONE })));
	},
	/** "Lost Order" on one line (`lost=0` takes it back). */
	lineLost: async ({ request, locals }) => {
		const c = await context(request, locals);
		if (!c.soId || !c.lineId) return fail(400, { error: 'Data tidak valid.' });
		const lost = c.form.get('lost') !== '0';
		return run('line lost', async () =>
			(await lostOrderLine(c.memberId, c.user, c.soId!, c.lineId!, lost)) ? { success: true, lost } : fail(404, { error: 'Item tidak ditemukan atau statusnya sudah berubah.' })
		);
	}
};
