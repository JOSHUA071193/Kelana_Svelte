import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	addLbmLine,
	approveLbm,
	deleteLbm,
	deleteLbmLine,
	getLbm,
	getLbmLookups,
	insertLbm,
	listLbm,
	listLbmLines,
	updateLbm
} from '$lib/server/repositories/penerimaan';
import type { LbmTab } from '$lib/types/penerimaan';
import type { Actions, PageServerLoad } from './$types';

/**
 * Penerimaan Pembelian Barang (COT Purchase22). `?tab=draft|history`; `?lbm=` the receipt whose
 * lines show below the grid and in its form.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab: LbmTab = url.searchParams.get('tab') === 'history' ? 'history' : 'draft';
	const [member, lookups, result] = await Promise.all([getMemberInfo(memberId), getLbmLookups(memberId), listLbm(memberId, tab, parseTableParams(url, '', 10))]);
	const lbmParam = Number(url.searchParams.get('lbm'));
	const selected = Number.isSafeInteger(lbmParam) && lbmParam > 0 ? ((await getLbm(memberId, tab, lbmParam)) ?? null) : null;
	const lines = selected ? await listLbmLines(memberId, Number(selected.id)) : [];
	return { memberId, member, tab, lookups, result, lbmId: selected?.id ?? null, selected, lines };
};

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const str = (k: string) => String(form.get(k) ?? '').trim();
	const id = (k: string) => {
		const v = Number(str(k));
		return Number.isSafeInteger(v) && v > 0 ? v : null;
	};
	return { user: locals.user.username, memberId: await getMemberId(locals.user.username), str, id };
}

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[penerimaan ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Penerimaan tidak ditemukan atau sudah diproses.';

export const actions: Actions = {
	lbmSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const sjSupplier = c.str('sjSupplier').toUpperCase();
		if (sjSupplier.length > 25) return fail(400, { error: 'No. Surat Jalan maksimal 25 karakter.' });
		const keterangan = (c.str('keterangan') || '-').toUpperCase();
		if (keterangan.length > 100) return fail(400, { error: 'Keterangan maksimal 100 karakter.' });
		const lbmId = c.id('lbmId');
		if (lbmId) {
			return run('update', async () =>
				(await updateLbm(c.memberId, c.user, lbmId, sjSupplier, keterangan)) ? { success: true, lbmId: String(lbmId) } : fail(404, { error: GONE })
			);
		}
		const tgl = c.str('tgl');
		if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl) || Number.isNaN(Date.parse(tgl))) return fail(400, { error: 'Tanggal wajib diisi.' });
		const prinsipalId = c.str('prinsipalId');
		if (!prinsipalId) return fail(400, { error: 'Prinsipal wajib dipilih.' });
		const purchaseOrderId1 = c.id('purchaseOrderId1');
		if (!purchaseOrderId1) return fail(400, { error: 'Purchase Order wajib dipilih.' });
		const gudangId = c.str('gudangId');
		if (!gudangId) return fail(400, { error: 'Gudang tujuan wajib dipilih.' });
		return run('insert', async () => {
			const r = await insertLbm(c.memberId, c.user, { tgl, prinsipalId, purchaseOrderId1, gudangId, sjSupplier, keterangan });
			return r.ok ? { success: true, lbmId: r.lbmId } : fail(400, { error: r.error });
		});
	},
	lbmDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const lbmId = c.id('lbmId');
		if (!lbmId) return fail(400, { error: 'Data tidak valid.' });
		return run('delete', async () => ((await deleteLbm(c.memberId, lbmId)) ? { success: true } : fail(404, { error: GONE })));
	},
	/** "Approved Dokumen Penerimaan Barang". */
	lbmApprove: async ({ request, locals }) => {
		const c = await context(request, locals);
		const lbmId = c.id('lbmId');
		if (!lbmId) return fail(400, { error: 'Data tidak valid.' });
		return run('approve', async () => {
			const r = await approveLbm(c.memberId, c.user, lbmId);
			return r.ok ? { success: true, orderId: r.orderId } : fail(400, { error: r.error });
		});
	},
	lineAdd: async ({ request, locals }) => {
		const c = await context(request, locals);
		const lbmId = c.id('lbmId');
		const poLineId = c.id('poLineId');
		if (!lbmId) return fail(400, { error: 'Data tidak valid.' });
		if (!poLineId) return fail(400, { error: 'Item P.O wajib dipilih.' });
		const raw = c.str('qty3');
		const qty = raw === '' ? 0 : Number(raw);
		if (!Number.isFinite(qty) || qty <= 0) return fail(400, { error: 'Nilai tidak boleh < 0.' });
		return run('line', async () => {
			const r = await addLbmLine(c.memberId, c.user, lbmId, poLineId, Math.round(qty));
			return r.ok ? { success: true } : fail(400, { error: r.error });
		});
	},
	lineDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const lbmId = c.id('lbmId');
		const lineId = c.id('lineId');
		if (!lbmId || !lineId) return fail(400, { error: 'Data tidak valid.' });
		return run('line delete', async () => ((await deleteLbmLine(c.memberId, lbmId, lineId)) ? { success: true } : fail(404, { error: 'Item tidak ditemukan.' })));
	}
};
