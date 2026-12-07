import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { getMemberPpn } from '$lib/server/repositories/uang-muka';
import { approveUmb, deleteUmb, getUmbPo, insertUmb, listUmb, supplierExists, updateUmb, type UmbValues } from '$lib/server/repositories/uang-muka-pembelian';
import type { UmbTab } from '$lib/types/uang-muka-pembelian';
import type { Actions, PageServerLoad } from './$types';

/** Generate Uang Muka Pembelian (COT Purchase24). `?tab=uang-muka|history`. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const tab: UmbTab = url.searchParams.get('tab') === 'history' ? 'history' : 'uang-muka';
	const [member, result, ppn] = await Promise.all([getMemberInfo(memberId), listUmb(memberId, user, tab, parseTableParams(url, '', 15)), getMemberPpn(memberId)]);
	return { memberId, member, tab, result, ppn };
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
		console.error(`[uang-muka-pembelian ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Uang muka tidak ditemukan atau sudah diproses.';
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

function parseValues(c: Awaited<ReturnType<typeof context>>): UmbValues | string {
	const tgl = c.str('tgl');
	if (!isDate(tgl)) return 'Tanggal wajib diisi.';
	const tglJthTempo = c.str('tglJthTempo');
	if (!isDate(tglJthTempo)) return 'Tanggal Jth Tempo wajib diisi.';
	if (tglJthTempo < tgl) return 'Tanggal Jth Tempo tidak boleh sebelum Tanggal.';
	const raw = c.str('totalKotor');
	const totalKotor = raw === '' ? 0 : Number(raw);
	if (!Number.isFinite(totalKotor) || totalKotor <= 0) return 'Total Kotor harus lebih dari 0.';
	if (totalKotor > 9_999_999_999_999) return 'Total Kotor terlalu besar.';
	const keterangan = c.str('keterangan').toUpperCase();
	if (!keterangan) return 'Keterangan wajib diisi.';
	if (keterangan.length > 100) return 'Keterangan maksimal 100 karakter.';
	return { tgl, tglJthTempo, totalKotor: Math.round(totalKotor * 100) / 100, keterangan };
}

export const actions: Actions = {
	umSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const v = parseValues(c);
		if (typeof v === 'string') return fail(400, { error: v });
		const umId = c.id('umId');
		if (umId) return run('update', async () => ((await updateUmb(c.memberId, c.user, umId, v)) ? { success: true } : fail(404, { error: GONE })));
		const supplierId = c.str('supplierId');
		if (!supplierId || !(await supplierExists(c.memberId, supplierId))) return fail(400, { error: 'Supplier wajib dipilih.' });
		const poId = c.id('purchaseOrderId1');
		const po = poId ? await getUmbPo(c.memberId, supplierId, poId) : undefined;
		if (!po) return fail(400, { error: 'Purchase Order wajib dipilih dari P.O supplier ini yang belum selesai.' });
		return run('insert', async () => ({ success: true, umId: await insertUmb(c.memberId, c.user, supplierId, po, v) }));
	},
	umDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const umId = c.id('umId');
		if (!umId) return fail(400, { error: 'Data tidak valid.' });
		return run('delete', async () => ((await deleteUmb(c.memberId, c.user, umId)) ? { success: true } : fail(404, { error: GONE })));
	},
	/** "Approved Dokumen". */
	umApprove: async ({ request, locals }) => {
		const c = await context(request, locals);
		const umId = c.id('umId');
		if (!umId) return fail(400, { error: 'Data tidak valid.' });
		return run('approve', async () => {
			const r = await approveUmb(c.memberId, c.user, umId);
			return r.ok ? { success: true, buktiId: r.buktiId } : fail(400, { error: r.error });
		});
	}
};
