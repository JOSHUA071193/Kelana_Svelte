import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	deletePo,
	deletePoLines,
	getPo,
	insertPo,
	listPo,
	listPoLines,
	prosesPo,
	savePoLinePot,
	updateBiayaImpor,
	updatePo,
	type PoHeader
} from '$lib/server/repositories/purchase-order';
import { DARI, KODE_PO, type PoTab } from '$lib/types/purchase-order';
import type { Actions, PageServerLoad } from './$types';

/**
 * Generate Purchase Order (COT Purchase21). `?tab=draft|history` picks the tab (PURCHASE ORDER /
 * HISTORY PURCHASE ORDER); `?po=` the P.O whose lines show below the grid and in its form.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const tab: PoTab = url.searchParams.get('tab') === 'history' ? 'history' : 'draft';
	const [member, result] = await Promise.all([getMemberInfo(memberId), listPo(memberId, user, tab, parseTableParams(url, '', 10))]);
	const poParam = Number(url.searchParams.get('po'));
	const selected = Number.isSafeInteger(poParam) && poParam > 0 ? ((await getPo(memberId, user, tab, poParam)) ?? null) : null;
	const lines = selected ? await listPoLines(memberId, Number(selected.id)) : [];
	return { memberId, member, tab, result, poId: selected?.id ?? null, selected, lines };
};

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const str = (k: string) => String(form.get(k) ?? '').trim();
	const num = (k: string) => (str(k) === '' ? 0 : Number(str(k)));
	const id = (k: string) => {
		const v = Number(str(k));
		return Number.isSafeInteger(v) && v > 0 ? v : null;
	};
	return { user, memberId, str, num, id };
}

type Ctx = Awaited<ReturnType<typeof context>>;

const r2 = (v: number) => Math.round(v * 100) / 100;

/** The header fields both forms have, checked like the old ones; Keterangan in upper case. */
function parseHeader(c: Ctx): PoHeader | string {
	const kodePo = c.str('kodePo');
	if (!KODE_PO.some((o) => o.value === kodePo)) return 'Kode P.O. wajib dipilih.';
	const ppn = c.num('ppn');
	if (!Number.isFinite(ppn) || ppn < 0 || ppn > 100) return '% PPN harus 0 sampai 100.';
	const pot = c.num('pot');
	if (!Number.isFinite(pot) || pot < 0 || pot > 100) return '% Pot. Khusus harus 0 sampai 100.';
	const keterangan = (c.str('keterangan') || '-').toUpperCase();
	if (keterangan.length > 100) return 'Keterangan maksimal 100 karakter.';
	return { kodePo, ppn: r2(ppn), pot: r2(pot), keterangan };
}

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[generate-po ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Purchase order tidak ditemukan atau sudah diproses.';

export const actions: Actions = {
	poSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const poId = c.id('poId');
		const h = parseHeader(c);
		if (typeof h === 'string') return fail(400, { error: h });
		if (poId) {
			return run('update', async () => ((await updatePo(c.memberId, c.user, poId, h)) ? { success: true, poId: String(poId) } : fail(404, { error: GONE })));
		}
		const tgl = c.str('tgl');
		if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl) || Number.isNaN(Date.parse(tgl))) return fail(400, { error: 'Tanggal wajib diisi.' });
		const praPoId = c.id('praPoId');
		if (!praPoId) return fail(400, { error: 'Reff P.O. Pink wajib dipilih.' });
		return run('insert', async () => {
			const r = await insertPo(c.memberId, c.user, praPoId, tgl, h);
			return r.ok ? { success: true, poId: r.poId } : fail(400, { error: r.error });
		});
	},
	poDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const poId = c.id('poId');
		if (!poId) return fail(400, { error: 'Data tidak valid.' });
		return run('delete', async () => ((await deletePo(c.memberId, c.user, poId)) ? { success: true } : fail(404, { error: GONE })));
	},
	/** "Proses Generate Purchase Order". */
	poProses: async ({ request, locals }) => {
		const c = await context(request, locals);
		const poId = c.id('poId');
		if (!poId) return fail(400, { error: 'Data tidak valid.' });
		return run('proses', async () => {
			const r = await prosesPo(c.memberId, c.user, poId);
			return r.ok ? { success: true, orderId: r.orderId } : fail(400, { error: r.error });
		});
	},
	/** History: "Input Biaya Impor". */
	biayaImpor: async ({ request, locals }) => {
		const c = await context(request, locals);
		const poId = c.id('poId');
		if (!poId) return fail(400, { error: 'Data tidak valid.' });
		const v = c.num('biayaImpor');
		if (!Number.isFinite(v) || v < 0 || v > 999_999_999_999) return fail(400, { error: 'Biaya Impor tidak valid.' });
		return run('biaya impor', async () =>
			(await updateBiayaImpor(c.memberId, c.user, poId, r2(v))) ? { success: true } : fail(404, { error: 'Purchase order tidak ditemukan.' })
		);
	},
	lineSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const poId = c.id('poId');
		const lineId = c.id('lineId');
		if (!poId || !lineId) return fail(400, { error: 'Data tidak valid.' });
		const pot1 = c.num('pot1');
		const pot2 = c.num('pot2');
		if ([pot1, pot2].some((p) => !Number.isFinite(p) || p < 0 || p > 100)) return fail(400, { error: '% Potongan harus 0 sampai 100.' });
		const pot2Netto = c.str('pot2Netto') || 'N';
		if (!DARI.some((o) => o.value === pot2Netto)) return fail(400, { error: 'Pilihan Dari Netto tidak valid.' });
		return run('line', async () => {
			const r = await savePoLinePot(c.memberId, c.user, poId, lineId, { pot1: r2(pot1), pot2: r2(pot2), pot2Netto });
			return r.ok ? { success: true } : fail(400, { error: r.error });
		});
	},
	/** One line (lineId), or the old "Delete All" (no lineId). */
	lineDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const poId = c.id('poId');
		if (!poId) return fail(400, { error: 'Data tidak valid.' });
		const lineId = c.id('lineId');
		return run('line delete', async () =>
			(await deletePoLines(c.memberId, c.user, poId, lineId)) > 0 ? { success: true } : fail(404, { error: 'Item tidak ditemukan atau P.O sudah diproses.' })
		);
	}
};
