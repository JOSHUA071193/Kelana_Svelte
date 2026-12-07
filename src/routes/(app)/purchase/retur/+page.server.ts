import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	addReturLine,
	approveRetur,
	deleteRetur,
	deleteReturLine,
	getRetur,
	getReturLookups,
	insertRetur,
	listRetur,
	listReturLines,
	updateRetur
} from '$lib/server/repositories/retur-pembelian';
import type { ReturTab } from '$lib/types/retur-pembelian';
import type { Actions, PageServerLoad } from './$types';

/** Pengeluaran Retur Pembelian (COT Purchase23). `?tab=draft|history`; `?lbk=` the return whose form / detail is open. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab: ReturTab = url.searchParams.get('tab') === 'history' ? 'history' : 'draft';
	const [member, lookups, result] = await Promise.all([getMemberInfo(memberId), getReturLookups(memberId), listRetur(memberId, tab, parseTableParams(url, '', 10))]);
	const param = Number(url.searchParams.get('lbk'));
	const selected = Number.isSafeInteger(param) && param > 0 ? ((await getRetur(memberId, tab, param)) ?? null) : null;
	const lines = selected ? await listReturLines(memberId, Number(selected.id)) : [];
	return { memberId, member, tab, lookups, result, lbkId: selected?.id ?? null, selected, lines };
};

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const str = (k: string) => String(form.get(k) ?? '').trim();
	const id = (k: string) => {
		const v = Number(str(k));
		return Number.isSafeInteger(v) && v > 0 ? v : null;
	};
	const num = (k: string) => (str(k) === '' ? 0 : Number(str(k)));
	return { user: locals.user.username, memberId: await getMemberId(locals.user.username), str, id, num };
}

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[retur-pembelian ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Retur tidak ditemukan atau sudah diproses.';
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export const actions: Actions = {
	lbkSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const keterangan = c.str('keterangan').toUpperCase() || '-';
		if (keterangan.length > 100) return fail(400, { error: 'Keterangan maksimal 100 karakter.' });
		const lbkId = c.id('lbkId');
		if (lbkId) return run('update', async () => ((await updateRetur(c.memberId, c.user, lbkId, keterangan)) ? { success: true, lbkId: String(lbkId) } : fail(404, { error: GONE })));
		const tgl = c.str('tgl');
		if (!isDate(tgl)) return fail(400, { error: 'Tanggal wajib diisi.' });
		const prinsipalId = c.str('prinsipalId');
		if (!prinsipalId) return fail(400, { error: 'Prinsipal wajib dipilih.' });
		const purchaseOrderId1 = c.id('purchaseOrderId1');
		if (!purchaseOrderId1) return fail(400, { error: 'Purchase Order wajib dipilih.' });
		const divisiId = c.str('divisiId');
		const gudangId = c.str('gudangId');
		return run('insert', async () => {
			const r = await insertRetur(c.memberId, c.user, { tgl, prinsipalId, purchaseOrderId1, divisiId, gudangId, keterangan });
			return r.ok ? { success: true, lbkId: r.returId } : fail(400, { error: r.error });
		});
	},
	lbkDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const lbkId = c.id('lbkId');
		if (!lbkId) return fail(400, { error: 'Data tidak valid.' });
		return run('delete', async () => ((await deleteRetur(c.memberId, lbkId)) ? { success: true } : fail(404, { error: GONE })));
	},
	/** "Approved Dokumen Pengeluaran Retur Barang". */
	lbkApprove: async ({ request, locals }) => {
		const c = await context(request, locals);
		const lbkId = c.id('lbkId');
		if (!lbkId) return fail(400, { error: 'Data tidak valid.' });
		return run('approve', async () => {
			const r = await approveRetur(c.memberId, c.user, lbkId);
			return r.ok ? { success: true, orderId: r.orderId } : fail(400, { error: r.error });
		});
	},
	lineAdd: async ({ request, locals }) => {
		const c = await context(request, locals);
		const lbkId = c.id('lbkId');
		const idProduk = c.id('idProduk');
		if (!lbkId) return fail(400, { error: 'Data tidak valid.' });
		if (!idProduk) return fail(400, { error: 'Stok ID# wajib dipilih.' });
		const qty1 = c.num('qty1');
		const qty3 = c.num('qty3');
		const hrgBesar = c.num('hrgBesar');
		for (const [v, label] of [
			[qty1, 'Qty (Besar)'],
			[qty3, 'Qty (Kecil)'],
			[hrgBesar, 'Harga Besar']
		] as const) {
			if (!Number.isFinite(v) || v < 0 || v > 999_999_999_999) return fail(400, { error: `${label} tidak valid.` });
		}
		if (qty1 + qty3 <= 0) return fail(400, { error: 'Isi Qty (Besar) atau Qty (Kecil).' });
		return run('line add', async () => {
			const r = await addReturLine(c.memberId, c.user, lbkId, { idProduk, qty1: Math.round(qty1), qty3: Math.round(qty3), hrgBesar: Math.round(hrgBesar * 100) / 100 });
			return r.ok ? { success: true } : fail(400, { error: r.error });
		});
	},
	lineDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const lbkId = c.id('lbkId');
		const lineId = c.id('lineId');
		if (!lbkId || !lineId) return fail(400, { error: 'Data tidak valid.' });
		return run('line delete', async () => ((await deleteReturLine(c.memberId, lbkId, lineId)) ? { success: true } : fail(404, { error: GONE })));
	}
};
