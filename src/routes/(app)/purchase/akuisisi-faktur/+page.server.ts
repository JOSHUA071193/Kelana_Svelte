import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { supplierExists } from '$lib/server/repositories/uang-muka-pembelian';
import {
	approveAf,
	deleteAf,
	deleteAfDetail,
	generateAfDetail,
	getAf,
	insertAf,
	listAf,
	listAfDetail,
	toggleAfDetail,
	updateAf,
	type AfValues
} from '$lib/server/repositories/akuisisi-faktur';
import type { AfTab } from '$lib/types/akuisisi-faktur';
import type { Actions, PageServerLoad } from './$types';

/** Akuisisi Faktur Pembelian (COT Purchase25). `?tab=draft|history`; `?af=` the invoice whose detail is open. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab: AfTab = url.searchParams.get('tab') === 'history' ? 'history' : 'draft';
	const [member, result] = await Promise.all([getMemberInfo(memberId), listAf(memberId, tab, parseTableParams(url, '', 10))]);
	const afParam = Number(url.searchParams.get('af'));
	const selected = Number.isSafeInteger(afParam) && afParam > 0 ? ((await getAf(memberId, tab, afParam)) ?? null) : null;
	const detail = selected ? await listAfDetail(memberId, Number(selected.id), tab) : [];
	return { memberId, member, tab, result, afId: selected?.id ?? null, selected, detail };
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
		console.error(`[akuisisi-faktur ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Faktur tidak ditemukan atau sudah diproses.';
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const r2 = (v: number) => Math.round(v * 100) / 100;

function parseValues(c: Awaited<ReturnType<typeof context>>): AfValues | string {
	const buktiId = c.str('buktiId').toUpperCase();
	if (!buktiId) return 'No. Faktur# wajib diisi.';
	if (buktiId.length > 25) return 'No. Faktur# maksimal 25 karakter.';
	const tgl = c.str('tgl');
	if (!isDate(tgl)) return 'Tanggal wajib diisi.';
	const tglJthTempo = c.str('tglJthTempo');
	if (!isDate(tglJthTempo)) return 'Tanggal Jth Tempo wajib diisi.';
	const totalKotor = c.num('totalKotor');
	if (!Number.isFinite(totalKotor) || Math.abs(totalKotor) > 9_999_999_999_999) return 'Total Kotor tidak valid.';
	const keterangan = c.str('keterangan').toUpperCase();
	if (!keterangan) return 'Keterangan wajib diisi.';
	if (keterangan.length > 100) return 'Keterangan maksimal 100 karakter.';
	return { buktiId, tgl, tglJthTempo, totalKotor: r2(totalKotor), keterangan };
}

export const actions: Actions = {
	afSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const v = parseValues(c);
		if (typeof v === 'string') return fail(400, { error: v });
		const afId = c.id('afId');
		if (afId) return run('update', async () => ((await updateAf(c.memberId, c.user, afId, v)) ? { success: true, afId: String(afId) } : fail(404, { error: GONE })));
		const supplierId = c.str('supplierId');
		if (!supplierId || !(await supplierExists(c.memberId, supplierId))) return fail(400, { error: 'Supplier wajib dipilih.' });
		const poId = c.id('purchaseOrderId1');
		if (!poId) return fail(400, { error: 'Purchase Order wajib dipilih.' });
		const totalPotongan = c.num('totalPotongan');
		if (!Number.isFinite(totalPotongan) || Math.abs(totalPotongan) > 9_999_999_999_999) return fail(400, { error: 'Total Potongan tidak valid.' });
		return run('insert', async () => {
			const r = await insertAf(c.memberId, c.user, supplierId, poId, { ...v, totalPotongan: r2(totalPotongan) });
			return r.ok ? { success: true, afId: r.apId } : fail(400, { error: r.error });
		});
	},
	afDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const afId = c.id('afId');
		if (!afId) return fail(400, { error: 'Data tidak valid.' });
		return run('delete', async () => ((await deleteAf(c.memberId, afId)) ? { success: true } : fail(404, { error: GONE })));
	},
	/** "Generate Detail LBM". */
	afGenerate: async ({ request, locals }) => {
		const c = await context(request, locals);
		const afId = c.id('afId');
		if (!afId) return fail(400, { error: 'Data tidak valid.' });
		return run('generate', async () => {
			const r = await generateAfDetail(c.memberId, afId);
			return r.ok ? { success: true, count: r.count } : fail(400, { error: r.error });
		});
	},
	/** "Approved Dokumen". */
	afApprove: async ({ request, locals }) => {
		const c = await context(request, locals);
		const afId = c.id('afId');
		if (!afId) return fail(400, { error: 'Data tidak valid.' });
		return run('approve', async () => {
			const r = await approveAf(c.memberId, c.user, afId);
			return r.ok ? { success: true } : fail(400, { error: r.error });
		});
	},
	/** "Select/Unselect" a detail row. */
	detailToggle: async ({ request, locals }) => {
		const c = await context(request, locals);
		const afId = c.id('afId');
		const detailId = c.id('detailId');
		if (!afId || !detailId) return fail(400, { error: 'Data tidak valid.' });
		return run('toggle', async () => ((await toggleAfDetail(c.memberId, afId, detailId)) ? { success: true } : fail(400, { error: 'Data sudah tidak bisa diperbaiki lagi.' })));
	},
	detailDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const afId = c.id('afId');
		const detailId = c.id('detailId');
		if (!afId || !detailId) return fail(400, { error: 'Data tidak valid.' });
		return run('detail delete', async () =>
			(await deleteAfDetail(c.memberId, afId, detailId)) ? { success: true } : fail(400, { error: 'Data sudah tidak bisa diperbaiki lagi.' })
		);
	}
};
