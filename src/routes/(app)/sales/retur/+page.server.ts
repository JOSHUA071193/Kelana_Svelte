import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	customerExists,
	deleteRetur,
	deleteReturLine,
	getRetur,
	getReturLookups,
	getReturSo,
	insertRetur,
	listRetur,
	listReturLines,
	prosesRetur,
	saveReturLine,
	updateRetur
} from '$lib/server/repositories/retur';
import { DARI, type ReturTab } from '$lib/types/retur';
import type { Actions, PageServerLoad } from './$types';

/** `?tab=retur|history`; `?sj=` the retur open in its form / view. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab: ReturTab = url.searchParams.get('tab') === 'history' ? 'history' : 'retur';
	const [member, lookups, result] = await Promise.all([getMemberInfo(memberId), getReturLookups(memberId), listRetur(memberId, tab, parseTableParams(url, '', 10))]);
	const sjParam = Number(url.searchParams.get('sj'));
	const selected = Number.isSafeInteger(sjParam) && sjParam > 0 ? await getRetur(memberId, tab, sjParam) : undefined;
	const lines = selected ? await listReturLines(memberId, sjParam) : [];
	return { memberId, member, tab, lookups, result, sjId: selected?.id ?? null, selected: selected ?? null, lines };
};

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const str = (k: string) => String(form.get(k) ?? '').trim();
	const num = (k: string) => (str(k) === '' ? 0 : Number(str(k)));
	const id = (k: string) => {
		const v = Number(str(k));
		return Number.isSafeInteger(v) && v > 0 ? v : null;
	};
	return { user: locals.user.username, memberId: await getMemberId(locals.user.username), str, num, id };
}

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[retur ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Retur tidak ditemukan atau sudah diproses.';
const r2 = (v: number) => Math.round(v * 100) / 100;

export const actions: Actions = {
	returSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const tgl = c.str('tgl');
		if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl) || Number.isNaN(Date.parse(tgl))) return fail(400, { error: 'Tanggal wajib diisi.' });
		const ppn = c.num('ppn');
		if (!Number.isFinite(ppn) || ppn < 0 || ppn > 100) return fail(400, { error: '% PPN harus 0 sampai 100.' });
		const pot = c.num('pot');
		if (!Number.isFinite(pot) || pot < 0 || pot > 100) return fail(400, { error: '% Pot harus 0 sampai 100.' });
		const keterangan = (c.str('keterangan') || '-').toUpperCase();
		if (keterangan.length > 100) return fail(400, { error: 'Keterangan maksimal 100 karakter.' });
		const common = { tgl, ppn: r2(ppn), pot: r2(pot), keterangan };

		const sjId = c.id('sjId');
		if (sjId) {
			return run('update', async () => ((await updateRetur(c.memberId, sjId, common, c.user)) ? { success: true, sjId: String(sjId) } : fail(404, { error: GONE })));
		}
		const lookups = await getReturLookups(c.memberId);
		const divisiId = c.str('divisiId');
		if (!lookups.divisi.some((o) => o.value === divisiId)) return fail(400, { error: 'Divisi wajib dipilih.' });
		const salesmanId = c.str('salesmanId');
		if (!lookups.salesmen.some((o) => o.value === salesmanId)) return fail(400, { error: 'Salesman wajib dipilih.' });
		const customerId = c.str('customerId');
		if (!customerId || !(await customerExists(c.memberId, customerId))) return fail(400, { error: 'Customer wajib dipilih.' });
		const soId = c.id('salesOrderId1');
		const so = soId ? await getReturSo(c.memberId, customerId, soId) : undefined;
		if (!so) return fail(400, { error: 'Sales Order wajib dipilih dari SO customer ini yang sudah selesai.' });
		return run('insert', async () => ({ success: true, sjId: await insertRetur(c.memberId, { ...common, divisiId, salesmanId, customerId, so }, c.user) }));
	},
	returDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const sjId = c.id('sjId');
		if (!sjId) return fail(400, { error: 'Data tidak valid.' });
		return run('delete', async () => ((await deleteRetur(c.memberId, sjId)) ? { success: true } : fail(404, { error: GONE })));
	},
	/** "Proses Approved Dokumen". */
	returProses: async ({ request, locals }) => {
		const c = await context(request, locals);
		const sjId = c.id('sjId');
		if (!sjId) return fail(400, { error: 'Data tidak valid.' });
		return run('proses', async () => {
			const r = await prosesRetur(c.memberId, sjId, c.user);
			return r.ok ? { success: true, orderId: r.orderId, buktiId: r.buktiId } : fail(400, { error: r.error });
		});
	},
	lineSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const sjId = c.id('sjId');
		if (!sjId) return fail(400, { error: 'Data tidak valid.' });
		const lineId = c.id('lineId');
		const idProduk = c.id('idProduk');
		if (!lineId && !idProduk) return fail(400, { error: 'Produk wajib dipilih.' });
		const gudangId = c.str('gudangId');
		if (!gudangId) return fail(400, { error: 'Masuk Gudang wajib dipilih.' });
		const qty1 = c.num('qty1');
		const qty3 = c.num('qty3');
		if (![qty1, qty3].every((q) => Number.isFinite(q) && q >= 0 && q <= 999_999_999_999)) return fail(400, { error: 'Qty tidak valid.' });
		if (qty1 + qty3 <= 0) return fail(400, { error: 'Qty tidak boleh 0.' });
		const pots = [1, 2, 3, 4, 5].map((i) => c.num(`pot${i}`));
		if (pots.some((p) => !Number.isFinite(p) || p < 0 || p > 100)) return fail(400, { error: '% Potongan harus 0 sampai 100.' });
		const dari = [2, 3, 4, 5].map((i) => c.str(`pot${i}Netto`) || 'N');
		if (dari.some((d) => !DARI.some((o) => o.value === d))) return fail(400, { error: 'Pilihan Netto/Bruto tidak valid.' });
		return run('line', async () => {
			const r = await saveReturLine(
				c.memberId,
				sjId,
				lineId,
				{
					idProduk: idProduk ?? 0,
					gudangId,
					qty1: Math.round(qty1),
					qty3: Math.round(qty3),
					pot1: r2(pots[0]),
					pot2: r2(pots[1]),
					pot3: r2(pots[2]),
					pot4: r2(pots[3]),
					pot5: r2(pots[4]),
					pot2Netto: dari[0],
					pot3Netto: dari[1],
					pot4Netto: dari[2],
					pot5Netto: dari[3]
				},
				c.user
			);
			return r.ok ? { success: true } : fail(400, { error: r.error });
		});
	},
	lineDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const sjId = c.id('sjId');
		const lineId = c.id('lineId');
		if (!sjId || !lineId) return fail(400, { error: 'Data tidak valid.' });
		return run('line delete', async () => ((await deleteReturLine(c.memberId, sjId, lineId)) ? { success: true } : fail(404, { error: 'Item tidak ditemukan.' })));
	}
};
