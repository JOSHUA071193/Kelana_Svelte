import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { customerExists } from '$lib/server/repositories/retur';
import {
	batalPink,
	deletePink,
	deletePinkLine,
	getPink,
	getPinkLookups,
	insertPink,
	listPink,
	listPinkLines,
	prinsipalExists,
	prosesPink,
	savePinkLine,
	updatePink
} from '$lib/server/repositories/po-pink';
import { JENIS, type PinkTab } from '$lib/types/po-pink';
import type { Actions, PageServerLoad } from './$types';

/** `?tab=po-pink|cetak`; `?pp=` the request open in its form / view. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab: PinkTab = url.searchParams.get('tab') === 'cetak' ? 'cetak' : 'po-pink';
	const [member, lookups, result] = await Promise.all([getMemberInfo(memberId), getPinkLookups(memberId), listPink(memberId, tab, parseTableParams(url, '', 10))]);
	const ppParam = Number(url.searchParams.get('pp'));
	const selected = Number.isSafeInteger(ppParam) && ppParam > 0 ? await getPink(memberId, tab, ppParam) : undefined;
	const lines = selected ? await listPinkLines(memberId, ppParam) : [];
	return { memberId, member, tab, lookups, result, ppId: selected?.id ?? null, selected: selected ?? null, lines };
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
		console.error(`[po-pink ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'PO Pink tidak ditemukan atau sudah diproses.';

export const actions: Actions = {
	save: async ({ request, locals }) => {
		const c = await context(request, locals);
		const tanggal = c.str('tanggal');
		if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || Number.isNaN(Date.parse(tanggal))) return fail(400, { error: 'Tanggal wajib diisi.' });
		const customerId = c.str('customerId');
		if (!customerId || !(await customerExists(c.memberId, customerId))) return fail(400, { error: 'Customer wajib dipilih.' });
		const id = c.id('id');
		if (id) return run('update', async () => ((await updatePink(c.memberId, id, { tanggal, customerId }, c.user)) ? { success: true, id: String(id) } : fail(404, { error: GONE })));
		const jenisTransaksi = c.str('jenisTransaksi');
		if (!JENIS.some((o) => o.value === jenisTransaksi)) return fail(400, { error: 'Jenis P.O. wajib dipilih.' });
		const prinsipalId = c.str('prinsipalId');
		if (!prinsipalId || !(await prinsipalExists(c.memberId, prinsipalId))) return fail(400, { error: 'Prinsipal wajib dipilih.' });
		return run('insert', async () => ({ success: true, id: await insertPink(c.memberId, { tanggal, jenisTransaksi, prinsipalId, customerId }, c.user) }));
	},
	remove: async ({ request, locals }) => {
		const c = await context(request, locals);
		const id = c.id('id');
		if (!id) return fail(400, { error: 'Data tidak valid.' });
		return run('delete', async () => ((await deletePink(c.memberId, id)) ? { success: true } : fail(404, { error: GONE })));
	},
	proses: async ({ request, locals }) => {
		const c = await context(request, locals);
		const id = c.id('id');
		if (!id) return fail(400, { error: 'Data tidak valid.' });
		return run('proses', async () => {
			const r = await prosesPink(c.memberId, id, c.user);
			return r.ok ? { success: true, orderId: r.orderId } : fail(400, { error: r.error });
		});
	},
	batal: async ({ request, locals }) => {
		const c = await context(request, locals);
		const id = c.id('id');
		if (!id) return fail(400, { error: 'Data tidak valid.' });
		return run('batal', async () => {
			const r = await batalPink(c.memberId, id, c.user);
			return r.ok ? { success: true } : fail(400, { error: r.error });
		});
	},
	lineSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const id = c.id('id');
		if (!id) return fail(400, { error: 'Data tidak valid.' });
		const lineId = c.id('lineId');
		const idProduk = c.id('idProduk');
		if (!lineId && !idProduk) return fail(400, { error: 'Produk wajib dipilih.' });
		const qty = c.num('qty');
		const qtySo = c.num('qtySo');
		if (![qty, qtySo].every((q) => Number.isFinite(q) && q >= 0 && q <= 999_999_999_999)) return fail(400, { error: 'Qty Tidak boleh < 0.' });
		return run('line', async () => {
			const r = await savePinkLine(c.memberId, id, lineId, { idProduk: idProduk ?? 0, qty: Math.round(qty * 100) / 100, qtySo: Math.round(qtySo * 100) / 100 }, c.user);
			return r.ok ? { success: true } : fail(400, { error: r.error });
		});
	},
	lineDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const id = c.id('id');
		const lineId = c.id('lineId');
		if (!id || !lineId) return fail(400, { error: 'Data tidak valid.' });
		return run('line delete', async () => ((await deletePinkLine(c.memberId, id, lineId)) ? { success: true } : fail(404, { error: 'Item tidak ditemukan.' })));
	}
};
