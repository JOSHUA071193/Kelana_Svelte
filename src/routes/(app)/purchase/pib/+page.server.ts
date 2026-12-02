import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { approvePib, deletePib, getPib, insertPib, listPib, listPibItems, updatePib, type PibValues } from '$lib/server/repositories/pib';
import { PUNGUTAN, type PibTab } from '$lib/types/pib';
import type { Actions, PageServerLoad } from './$types';

/** PIB Import (COT PIB11). `?tab=draft|history`; `?pib=` the PIB whose form / detail is open. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab: PibTab = url.searchParams.get('tab') === 'history' ? 'history' : 'draft';
	const [member, result] = await Promise.all([getMemberInfo(memberId), listPib(memberId, tab, parseTableParams(url, '', 10))]);
	const pibParam = Number(url.searchParams.get('pib'));
	const selected = Number.isSafeInteger(pibParam) && pibParam > 0 ? ((await getPib(memberId, tab, pibParam)) ?? null) : null;
	const items = selected ? await listPibItems(memberId, Number(selected.id)) : [];
	return { memberId, member, tab, result, pibId: selected?.id ?? null, selected, items };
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
	return { memberId: await getMemberId(locals.user.username), str, id, num };
}

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[pib ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'PIB tidak ditemukan atau sudah di-approve.';
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const r2 = (v: number) => Math.round(v * 100) / 100;

function parseValues(c: Awaited<ReturnType<typeof context>>): PibValues | string {
	const pibNo = c.str('pibNo').toUpperCase();
	if (!pibNo) return 'No. PIB wajib diisi.';
	if (pibNo.length > 50) return 'No. PIB maksimal 50 karakter.';
	const tglPib = c.str('tglPib');
	if (!isDate(tglPib)) return 'Tanggal PIB wajib diisi.';
	const money = (k: string, label: string) => {
		const v = c.num(k);
		return Number.isFinite(v) && v >= 0 && v <= 9_999_999_999_999 ? r2(v) : `${label} tidak valid.`;
	};
	const rateRp = money('rateRp', 'Rate Rp.');
	const totalOrder = money('totalOrder', 'Total Order');
	const totalAssuransi = money('totalAssuransi', 'Total Assuransi');
	const totalFreight = money('totalFreight', 'Total Freight');
	for (const v of [rateRp, totalOrder, totalAssuransi, totalFreight]) if (typeof v === 'string') return v;
	const levies = {} as PibValues['levies'];
	for (const p of PUNGUTAN) {
		const persen = c.num(`p_${p.key}`);
		const bayar = c.num(`b_${p.key}`);
		if (!Number.isFinite(persen) || persen < 0 || persen > 999_999) return `% ${p.label} tidak valid.`;
		if (!Number.isFinite(bayar) || bayar < 0 || bayar > 999_999) return `% Pembayaran ${p.label} tidak valid.`;
		levies[p.key] = { persen: r2(persen), bayar: r2(bayar) };
	}
	return {
		pibNo,
		tglPib,
		rateRp: rateRp as number,
		totalOrder: totalOrder as number,
		totalAssuransi: totalAssuransi as number,
		totalFreight: totalFreight as number,
		levies
	};
}

export const actions: Actions = {
	pibSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const v = parseValues(c);
		if (typeof v === 'string') return fail(400, { error: v });
		const pibId = c.id('pibId');
		if (pibId) return run('update', async () => ((await updatePib(c.memberId, pibId, v)) ? { success: true, pibId: String(pibId) } : fail(404, { error: GONE })));
		const poId = c.id('purchaseOrderId1');
		if (!poId) return fail(400, { error: 'Purchase Order wajib dipilih.' });
		return run('insert', async () => {
			const r = await insertPib(c.memberId, poId, v);
			return r.ok ? { success: true, pibId: r.pibId } : fail(400, { error: r.error });
		});
	},
	pibDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const pibId = c.id('pibId');
		if (!pibId) return fail(400, { error: 'Data tidak valid.' });
		return run('delete', async () => ((await deletePib(c.memberId, pibId)) ? { success: true } : fail(404, { error: GONE })));
	},
	/** "Approved Dokumen". */
	pibApprove: async ({ request, locals }) => {
		const c = await context(request, locals);
		const pibId = c.id('pibId');
		if (!pibId) return fail(400, { error: 'Data tidak valid.' });
		return run('approve', async () => {
			const r = await approvePib(c.memberId, pibId);
			return r.ok ? { success: true } : fail(400, { error: r.error });
		});
	}
};
