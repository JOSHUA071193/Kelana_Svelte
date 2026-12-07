import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	addKwLine,
	customerOfMember,
	deleteKwitansi,
	deleteKwLine,
	getKwitansi,
	getUangMuka,
	insertKwitansi,
	listKwitansi,
	listKwLines,
	prosesKwitansi,
	updateKwitansi,
	updateKwLine,
	type KwHeader
} from '$lib/server/repositories/kwitansi';
import type { KwTab } from '$lib/types/kwitansi';
import type { Actions, PageServerLoad } from './$types';

const TABS: KwTab[] = ['uang-muka', 'tagihan', 'cetak'];
const toTab = (v: unknown): KwTab => (TABS.includes(v as KwTab) ? (v as KwTab) : 'uang-muka');

/** `?tab=` uang-muka | tagihan | cetak; `?kw=` the receipt open in its form / view. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab = toTab(url.searchParams.get('tab'));
	const [member, result] = await Promise.all([getMemberInfo(memberId), listKwitansi(memberId, tab, parseTableParams(url, '', 10))]);
	const kwParam = Number(url.searchParams.get('kw'));
	const selected = Number.isSafeInteger(kwParam) && kwParam > 0 ? await getKwitansi(memberId, tab, kwParam) : undefined;
	const lines = selected ? await listKwLines(memberId, kwParam) : [];
	return { memberId, member, tab, result, kwId: selected?.id ?? null, selected: selected ?? null, lines };
};

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const str = (k: string) => String(form.get(k) ?? '').trim();
	const id = (k: string) => {
		const v = Number(str(k));
		return Number.isSafeInteger(v) && v > 0 ? v : null;
	};
	const tab = toTab(str('tab'));
	return { user: locals.user.username, memberId: await getMemberId(locals.user.username), str, id, tab };
}
type Ctx = Awaited<ReturnType<typeof context>>;

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[kwitansi ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Kwitansi tidak ditemukan atau sudah diproses.';

/** The header form: Nama Penerima in upper case as the old converter did; Uang Muka from the customer's list. */
async function parseHeader(c: Ctx, tab: Exclude<KwTab, 'cetak'>, customerId: string): Promise<KwHeader | string> {
	if (!customerId) return 'Kode Customer wajib dipilih.';
	const namaPenerima = c.str('namaPenerima').toUpperCase();
	if (!namaPenerima) return 'Nama Penerima wajib diisi.';
	if (namaPenerima.length > 150) return 'Nama Penerima maksimal 150 karakter.';
	const tgl = c.str('tgl');
	if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl) || Number.isNaN(Date.parse(tgl))) return 'Tanggal Kwitansi wajib diisi.';
	const keterangan = c.str('keterangan');
	if (!keterangan) return 'Untuk Pembayaran wajib diisi.';
	if (keterangan.length > 250) return 'Untuk Pembayaran maksimal 250 karakter.';
	const h: KwHeader = { customerId, namaPenerima, tgl, keterangan };
	if (tab === 'uang-muka') {
		const arId = c.id('arId');
		if (!arId) return 'Uang Muka wajib dipilih.';
		const um = await getUangMuka(c.memberId, customerId, arId);
		if (!um) return 'Uang Muka tidak ditemukan untuk customer ini.';
		h.uangMuka = { arId, salesOrderId1: Number(um.salesOrderId1) || 0, totalNetto: Number(um.nilai) };
	}
	return h;
}

const draftTab = (c: Ctx) => (c.tab === 'cetak' ? null : c.tab);

export const actions: Actions = {
	kwSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const tab = draftTab(c);
		if (!tab) return fail(400, { error: 'Data tidak valid.' });
		const kwId = c.id('kwId');
		if (kwId) {
			const current = await getKwitansi(c.memberId, tab, kwId);
			if (!current) return fail(404, { error: GONE });
			const h = await parseHeader(c, tab, current.customerId);
			if (typeof h === 'string') return fail(400, { error: h });
			return run('update', async () => ((await updateKwitansi(c.memberId, tab, kwId, h, c.user)) ? { success: true, kwId: String(kwId) } : fail(404, { error: GONE })));
		}
		const customerId = c.str('customerId');
		if (customerId && !(await customerOfMember(c.memberId, customerId))) return fail(400, { error: 'Customer tidak ditemukan.' });
		const h = await parseHeader(c, tab, customerId);
		if (typeof h === 'string') return fail(400, { error: h });
		return run('insert', async () => ({ success: true, kwId: await insertKwitansi(c.memberId, tab, h, c.user) }));
	},
	kwDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const tab = draftTab(c);
		const kwId = c.id('kwId');
		if (!tab || !kwId) return fail(400, { error: 'Data tidak valid.' });
		return run('delete', async () => ((await deleteKwitansi(c.memberId, tab, kwId)) ? { success: true } : fail(404, { error: GONE })));
	},
	kwProses: async ({ request, locals }) => {
		const c = await context(request, locals);
		const tab = draftTab(c);
		const kwId = c.id('kwId');
		if (!tab || !kwId) return fail(400, { error: 'Data tidak valid.' });
		return run('proses', async () => {
			const r = await prosesKwitansi(c.memberId, tab, kwId, c.user);
			return r.ok ? { success: true, buktiId: r.buktiId } : fail(400, { error: r.error });
		});
	},
	/** An invoice on a Tagihan draft: new (`arId`) or its amount changed (`lineId`). */
	lineSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		const kwId = c.id('kwId');
		if (!kwId) return fail(400, { error: 'Data tidak valid.' });
		const raw = c.str('totalNetto');
		const total = raw === '' ? null : Number(raw);
		if (total !== null && (!Number.isFinite(total) || total <= 0)) return fail(400, { error: 'Total Netto harus lebih dari 0.' });
		if (total !== null && total > 9_999_999_999_999) return fail(400, { error: 'Total Netto terlalu besar.' });
		const amount = total === null ? null : Math.round(total * 100) / 100;
		const lineId = c.id('lineId');
		if (lineId) {
			if (amount === null) return fail(400, { error: 'Total Netto wajib diisi.' });
			return run('line update', async () => ((await updateKwLine(c.memberId, kwId, lineId, amount)) ? { success: true } : fail(404, { error: 'Invoice tidak ditemukan.' })));
		}
		const arId = c.id('arId');
		if (!arId) return fail(400, { error: 'Invoice wajib dipilih.' });
		return run('line add', async () => {
			const r = await addKwLine(c.memberId, kwId, arId, amount, c.user);
			return r.ok ? { success: true } : fail(400, { error: r.error });
		});
	},
	lineDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const kwId = c.id('kwId');
		const lineId = c.id('lineId');
		if (!kwId || !lineId) return fail(400, { error: 'Data tidak valid.' });
		return run('line delete', async () => ((await deleteKwLine(c.memberId, kwId, lineId)) ? { success: true } : fail(404, { error: 'Invoice tidak ditemukan.' })));
	}
};
