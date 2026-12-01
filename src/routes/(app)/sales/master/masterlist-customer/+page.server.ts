import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	addToMasterList,
	listAllActiveSalesmen,
	listDivisi,
	listMasterList,
	listSalesmen,
	removeFromMasterList,
	transferCustomers
} from '$lib/server/repositories/masterlist';
import type { Actions, PageServerLoad } from './$types';

/**
 * Divisi → Salesman → MasterList Customer, each picked from the one above (`?divisi=`,
 * `?salesman=`); like the old grids' autoHighlightFirstRow, the first one is picked when none is.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const [member, divisi, allSalesmen] = await Promise.all([getMemberInfo(memberId), listDivisi(memberId), listAllActiveSalesmen(memberId)]);
	const divisiId = divisi.find((d) => d.value === url.searchParams.get('divisi'))?.value ?? divisi[0]?.value ?? '';
	const salesmen = divisiId ? await listSalesmen(memberId, divisiId) : [];
	const salesmanId = salesmen.find((m) => m.value === url.searchParams.get('salesman'))?.value ?? salesmen[0]?.value ?? '';
	const result = salesmanId
		? await listMasterList(memberId, divisiId, salesmanId, parseTableParams(url, 'cust_', 15))
		: { rows: [], total: 0, page: 1, pageSize: 15, totalPages: 1 };
	return { memberId, member, divisi, divisiId, salesmen, salesmanId, allSalesmen, result };
};

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const memberId = await getMemberId(locals.user.username);
	return { form, memberId, actor: locals.user.username, str: (n: string) => String(form.get(n) ?? '').trim() };
}

export const actions: Actions = {
	/** "Proses MasterList" for the ticked customers. */
	add: async ({ request, locals }) => {
		const c = await context(request, locals);
		const divisiId = c.str('divisiId');
		const salesmanId = c.str('salesmanId');
		const ids = [...new Set(c.form.getAll('customerId').map((v) => String(v).trim()).filter(Boolean))];
		if (!(await listSalesmen(c.memberId, divisiId)).some((m) => m.value === salesmanId)) return fail(400, { error: 'Salesman tidak valid.' });
		if (ids.length === 0) return fail(400, { error: 'Centang minimal satu customer.' });
		if (ids.length > 2000) return fail(400, { error: 'Terlalu banyak customer sekaligus.' });
		try {
			const added = await addToMasterList(c.memberId, divisiId, salesmanId, ids, c.actor);
			return { success: true, added, skipped: ids.length - added };
		} catch (err) {
			console.error('[masterlist add]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	},
	remove: async ({ request, locals }) => {
		const c = await context(request, locals);
		const lineId = Number(c.str('lineId'));
		if (!Number.isSafeInteger(lineId) || lineId <= 0) return fail(400, { error: 'Data tidak valid.' });
		try {
			if (!(await removeFromMasterList(c.memberId, lineId))) return fail(404, { error: 'Data tidak ditemukan.' });
			return { success: true };
		} catch (err) {
			console.error('[masterlist remove]', err);
			return fail(500, { error: 'Gagal menghapus data.' });
		}
	},
	/** "Trans Mapping Cust". */
	transfer: async ({ request, locals }) => {
		const c = await context(request, locals);
		const from = c.str('fromSalesman');
		const to = c.str('toSalesman');
		const active = await listAllActiveSalesmen(c.memberId);
		if (!active.some((m) => m.value === from) || !active.some((m) => m.value === to)) return fail(400, { error: 'Salesman wajib dipilih dari daftar.' });
		if (from === to) return fail(400, { error: 'Pilih salesman tujuan yang lain.' });
		try {
			return { success: true, moved: await transferCustomers(c.memberId, from, to, c.actor) };
		} catch (err) {
			console.error('[masterlist transfer]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	}
};
