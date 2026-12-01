import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { customerExists } from '$lib/server/repositories/retur';
import { approveUm, deleteUm, getMemberPpn, getUm, getUmSo, insertUm, listUm, updateUm, type UmValues } from '$lib/server/repositories/uang-muka';
import type { UmTab } from '$lib/types/uang-muka';
import type { Actions, PageServerLoad } from './$types';

/** `?tab=uang-muka|history`; `?um=` the down payment open in its form / view. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab: UmTab = url.searchParams.get('tab') === 'history' ? 'history' : 'uang-muka';
	const [member, result, ppn] = await Promise.all([getMemberInfo(memberId), listUm(memberId, tab, parseTableParams(url, '', 10)), getMemberPpn(memberId)]);
	const umParam = Number(url.searchParams.get('um'));
	const selected = Number.isSafeInteger(umParam) && umParam > 0 ? await getUm(memberId, tab, umParam) : undefined;
	return { memberId, member, tab, result, ppn, umId: selected?.id ?? null, selected: selected ?? null };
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
		console.error(`[uang-muka ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Uang muka tidak ditemukan atau sudah diproses.';
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

function parseValues(c: Awaited<ReturnType<typeof context>>): UmValues | string {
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
		if (umId) return run('update', async () => ((await updateUm(c.memberId, umId, v, c.user)) ? { success: true, umId: String(umId) } : fail(404, { error: GONE })));
		const customerId = c.str('customerId');
		if (!customerId || !(await customerExists(c.memberId, customerId))) return fail(400, { error: 'Customer wajib dipilih.' });
		const soId = c.id('salesOrderId1');
		const so = soId ? await getUmSo(c.memberId, customerId, soId) : undefined;
		if (!so) return fail(400, { error: 'Sales Order wajib dipilih dari SO KONTRAK customer ini yang belum selesai.' });
		return run('insert', async () => ({ success: true, umId: await insertUm(c.memberId, customerId, so, v, c.user) }));
	},
	umDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const umId = c.id('umId');
		if (!umId) return fail(400, { error: 'Data tidak valid.' });
		return run('delete', async () => ((await deleteUm(c.memberId, umId)) ? { success: true } : fail(404, { error: GONE })));
	},
	/** "Approved Dokumen". */
	umApprove: async ({ request, locals }) => {
		const c = await context(request, locals);
		const umId = c.id('umId');
		if (!umId) return fail(400, { error: 'Data tidak valid.' });
		return run('approve', async () => {
			const r = await approveUm(c.memberId, umId, c.user);
			return r.ok ? { success: true, buktiId: r.buktiId } : fail(400, { error: r.error });
		});
	}
};
