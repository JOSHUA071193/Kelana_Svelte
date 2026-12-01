import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	deleteSo,
	deleteSoLine,
	getDraft,
	getSoLookups,
	insertSo,
	listSo,
	listSoCustomers,
	listSoLines,
	prosesSo,
	saveSoLine,
	soVisible,
	updateSo,
	type SoHeader,
	type SoTab
} from '$lib/server/repositories/sales-order';
import { DARI, STATUS_ORDER } from '$lib/types/sales-order';
import type { Actions, PageServerLoad } from './$types';

/** The old `New` rule: PPN 11%. */
const PPN = 11;

/**
 * `?tab=draft|history` picks the tab (draft = SALES ORDER, history = HISTORY SALES ORDER);
 * `?so=` the order whose lines show below the grid and in its edit form.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const tab: SoTab = url.searchParams.get('tab') === 'history' ? 'history' : 'draft';
	const [member, lookups, result] = await Promise.all([
		getMemberInfo(memberId),
		getSoLookups(memberId),
		listSo(memberId, user, tab, parseTableParams(url, '', 10))
	]);
	const soParam = Number(url.searchParams.get('so'));
	const soId = Number.isSafeInteger(soParam) && soParam > 0 && (await soVisible(memberId, user, tab, soParam)) ? soParam : null;
	const [lines, selected] = soId
		? await Promise.all([listSoLines(memberId, soId), tab === 'draft' ? getDraft(memberId, user, soId) : Promise.resolve(undefined)])
		: [[], undefined];
	// `selected`: the draft the form edits — read on its own so it works whatever page the grid is on.
	return { memberId, member, tab, lookups, result, soId: soId ? String(soId) : null, lines, selected: selected ?? null, ppn: PPN };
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
	return { form, user, memberId, str, num, id };
}

type Ctx = Awaited<ReturnType<typeof context>>;

/** The header form, checked like the old one: lookups from their lists, text in upper case. */
async function parseHeader(c: Ctx, current?: { customerId: string; salesmanId: string; divisiId: string; gudangId: string }): Promise<SoHeader | string> {
	const lookups = await getSoLookups(c.memberId);
	const tgl = c.str('tgl');
	if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl) || Number.isNaN(Date.parse(tgl))) return 'Tanggal wajib diisi.';
	const statusOrder = c.str('statusOrder');
	if (!STATUS_ORDER.some((o) => o.value === statusOrder)) return 'Status Order tidak valid.';

	const divisiId = c.str('divisiId');
	if (!lookups.divisi.some((o) => o.value === divisiId) && divisiId !== current?.divisiId) return 'Divisi wajib dipilih.';
	const salesmanId = c.str('salesmanId');
	const salesman = lookups.salesmen.find((o) => o.value === salesmanId);
	if (!(salesman && salesman.divisiId === divisiId) && !(salesmanId === current?.salesmanId && divisiId === current?.divisiId)) {
		return 'Salesman wajib dipilih dari divisi ini.';
	}
	const customerId = c.str('customerId');
	const sameParty = current && customerId === current.customerId && salesmanId === current.salesmanId && divisiId === current.divisiId;
	if (!customerId) return 'Customer wajib dipilih.';
	if (!sameParty && !(await listSoCustomers(c.memberId, divisiId, salesmanId)).some((o) => o.customerId === customerId)) {
		return 'Customer tidak ada di MasterList salesman ini.';
	}
	const gudangId = c.str('gudangId');
	if (!lookups.gudang.some((o) => o.value === gudangId) && gudangId !== current?.gudangId) return 'Gudang wajib dipilih.';

	const orderReff = (c.str('orderReff') || '-').toUpperCase();
	if (orderReff.length > 25) return 'Order Reff maksimal 25 karakter.';
	const keterangan = (c.str('keterangan') || '-').toUpperCase();
	if (keterangan.length > 100) return 'Keterangan maksimal 100 karakter.';
	const pot = c.num('pot');
	if (!Number.isFinite(pot) || pot < 0 || pot > 100) return '% Pot. Tambahan harus 0 sampai 100.';

	return { tgl, statusOrder, divisiId, salesmanId, customerId, gudangId, orderReff, keterangan, pot: Math.round(pot * 100) / 100 };
}

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[generate-so ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

export const actions: Actions = {
	soSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const soId = c.id('soId');
		const current = soId ? await getDraft(c.memberId, c.user, soId) : undefined;
		if (soId && !current) return fail(404, { error: 'Sales order tidak ditemukan atau sudah diproses.' });
		const h = await parseHeader(c, current);
		if (typeof h === 'string') return fail(400, { error: h });
		return run('save', async () => {
			if (!soId) return { success: true, soId: await insertSo(c.memberId, h, PPN, c.user) };
			if (!(await updateSo(c.memberId, c.user, soId, h))) return fail(404, { error: 'Sales order tidak ditemukan atau sudah diproses.' });
			return { success: true, soId: String(soId) };
		});
	},
	soDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const soId = c.id('soId');
		if (!soId) return fail(400, { error: 'Data tidak valid.' });
		return run('delete', async () => ((await deleteSo(c.memberId, c.user, soId)) ? { success: true } : fail(404, { error: 'Sales order tidak ditemukan atau sudah diproses.' })));
	},
	/** "Proses Generate Surat Jalan". */
	soProses: async ({ request, locals }) => {
		const c = await context(request, locals);
		const soId = c.id('soId');
		if (!soId) return fail(400, { error: 'Data tidak valid.' });
		return run('proses', async () => {
			const r = await prosesSo(c.memberId, c.user, soId);
			return r.ok ? { success: true, orderId: r.orderId } : fail(400, { error: r.error });
		});
	},
	lineSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const soId = c.id('soId');
		const lineId = c.id('lineId');
		if (!soId) return fail(400, { error: 'Data tidak valid.' });
		const idProduk = c.id('idProduk');
		if (!lineId && !idProduk) return fail(400, { error: 'Produk wajib dipilih.' });
		const qty3 = c.num('qty3');
		if (!Number.isFinite(qty3) || qty3 <= 0) return fail(400, { error: 'Qty tidak boleh 0 atau minus.' });
		if (qty3 > 999_999_999_999) return fail(400, { error: 'Qty terlalu besar.' });
		const pots = [1, 2, 3, 4, 5].map((i) => c.num(`pot${i}`));
		if (pots.some((p) => !Number.isFinite(p) || p < 0 || p > 100)) return fail(400, { error: '% Potongan harus 0 sampai 100.' });
		const dari = [2, 3, 4, 5].map((i) => c.str(`pot${i}Netto`) || 'N');
		if (dari.some((d) => !DARI.some((o) => o.value === d))) return fail(400, { error: 'Pilihan Dari Netto tidak valid.' });
		const r2 = (v: number) => Math.round(v * 100) / 100;
		return run('line', async () => {
			const r = await saveSoLine(c.memberId, c.user, soId, lineId, {
				idProduk: idProduk ?? 0,
				qty3: r2(qty3),
				pot1: r2(pots[0]),
				pot2: r2(pots[1]),
				pot3: r2(pots[2]),
				pot4: r2(pots[3]),
				pot5: r2(pots[4]),
				pot2Netto: dari[0],
				pot3Netto: dari[1],
				pot4Netto: dari[2],
				pot5Netto: dari[3]
			});
			return r.ok ? { success: true } : fail(400, { error: r.error });
		});
	},
	lineDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const soId = c.id('soId');
		const lineId = c.id('lineId');
		if (!soId || !lineId) return fail(400, { error: 'Data tidak valid.' });
		return run('line delete', async () =>
			(await deleteSoLine(c.memberId, c.user, soId, lineId)) ? { success: true } : fail(404, { error: 'Item tidak ditemukan.' })
		);
	}
};
