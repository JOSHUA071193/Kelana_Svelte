import { error, fail, json, type ActionFailure, type RequestHandler } from '@sveltejs/kit';
import { parseExportParams, parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	approveBayar,
	bayarPartyExists,
	deleteBayar,
	deleteBayarLine,
	getBayar,
	insertBayar,
	kasBankExists,
	listBayar,
	listBayarAccounts,
	listBayarInvoices,
	listBayarLines,
	listBayarParties,
	listKasBank,
	saveBayarLine,
	unapproveBayar,
	updateBayar,
	type BayarValues,
	type LineInput
} from '$lib/server/repositories/bayar';
import { BAYAR, tipeOptions, type BayarSide, type BayarTab } from '$lib/types/bayar';

/**
 * The server side of /ar/pembayaran and /ap/pembayaran (AR05 / AP05): the same payment on the
 * customer or supplier side, so both routes share this module and pass their side.
 */

const tabOf = (url: URL): BayarTab => (url.searchParams.get('tab') === 'history' ? 'history' : 'draft');

/** `?tab=draft|history`; `?bayar=` the payment open in its detail popup. */
export async function loadBayar(side: BayarSide, url: URL, locals: App.Locals) {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab = tabOf(url);
	const [member, result] = await Promise.all([getMemberInfo(memberId), listBayar(memberId, side, tab, parseTableParams(url, '', 20))]);
	const idParam = Number(url.searchParams.get('bayar'));
	const selected = Number.isSafeInteger(idParam) && idParam > 0 ? await getBayar(memberId, side, tab, idParam) : undefined;
	const lines = selected ? await listBayarLines(memberId, side, idParam) : [];
	return { side, memberId, member, tab, result, isAdmin: locals.user.isAdmin === true, bayarId: selected?.id ?? null, selected: selected ?? null, lines };
}

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const str = (k: string) => String(form.get(k) ?? '').trim();
	const id = (k: string) => {
		const v = Number(str(k));
		return Number.isSafeInteger(v) && v > 0 ? v : null;
	};
	return { user: locals.user.username, isAdmin: locals.user.isAdmin === true, memberId: await getMemberId(locals.user.username), str, id };
}

type Ctx = Awaited<ReturnType<typeof context>>;
type ActionArgs = { request: Request; locals: App.Locals };
type Act = (args: ActionArgs) => Promise<ActionFailure<{ error: string }> | Record<string, unknown>>;

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[pembayaran ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Pembayaran tidak ditemukan atau sudah di-approve.';
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const MAX = 9_999_999_999_999;

/** A typed amount: 2 decimals; `negative` allows below 0 (an ACCOUNT line can be a debit). */
function amount(c: Ctx, key: string, label: string, negative = false): number | string {
	const raw = c.str(key);
	const v = raw === '' ? 0 : Number(raw);
	if (!Number.isFinite(v) || (!negative && v < 0)) return `${label} harus angka${negative ? '' : ' 0 atau lebih'}.`;
	if (Math.abs(v) > MAX) return `${label} terlalu besar.`;
	return Math.round(v * 100) / 100;
}

/** The header form's fields; Keterangan upper case as the old converter did. */
function parseValues(c: Ctx): BayarValues | string {
	const tgl = c.str('tgl');
	if (!isDate(tgl)) return 'Tanggal wajib diisi.';
	const nilaiPembayaran = amount(c, 'nilaiPembayaran', 'Nilai Pembayaran Rp');
	if (typeof nilaiPembayaran === 'string') return nilaiPembayaran;
	const keterangan = c.str('keterangan').toUpperCase();
	if (!keterangan) return 'Keterangan wajib diisi.';
	if (keterangan.length > 250) return 'Keterangan maksimal 250 karakter.';
	return { tgl, nilaiPembayaran, keterangan };
}

export function bayarActions(side: BayarSide): Record<string, Act> {
	const meta = BAYAR[side];
	return {
		save: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const v = parseValues(c);
			if (typeof v === 'string') return fail(400, { error: v });
			const id = c.id('id');
			if (id) return run('update', async () => ((await updateBayar(c.memberId, side, id, v, c.user)) ? { success: true, id: String(id) } : fail(404, { error: GONE })));
			const tipeDokumen = c.str('tipeDokumen');
			if (!tipeOptions(side).includes(tipeDokumen)) return fail(400, { error: 'Tipe Dokumen wajib dipilih.' });
			const kasBank = c.str('kasBank');
			if (!kasBank || !(await kasBankExists(c.memberId, kasBank))) return fail(400, { error: 'Account Kas/Bank wajib dipilih.' });
			const partyId = c.str('partyId');
			if (!partyId || !(await bayarPartyExists(c.memberId, side, partyId))) return fail(400, { error: `${meta.party} ID# wajib dipilih.` });
			return run('insert', async () => ({ success: true, id: await insertBayar(c.memberId, side, { tipeDokumen, kasBank, partyId }, v, c.user) }));
		},
		delete: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const id = c.id('id');
			if (!id) return fail(400, { error: 'Data tidak valid.' });
			return run('delete', async () => ((await deleteBayar(c.memberId, side, id)) ? { success: true } : fail(404, { error: GONE })));
		},
		/** A detail line: `jenis` is the side's PIUTANG / HUTANG or ACCOUNT. */
		lineSave: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const id = c.id('id');
			if (!id) return fail(400, { error: 'Data tidak valid.' });
			const lineId = c.id('lineId');
			const jenis = c.str('jenis');
			let input: LineInput;
			if (jenis === meta.jenisDoc) {
				const docId = c.id('docId');
				if (!lineId && !docId) return fail(400, { error: 'Faktur wajib dipilih.' });
				const nilai = amount(c, 'nilaiPembayaran', 'Nilai Pembayaran');
				if (typeof nilai === 'string') return fail(400, { error: nilai });
				const rate = amount(c, 'currRate', 'Curr.Rate Rp.');
				if (typeof rate === 'string') return fail(400, { error: rate });
				input = { jenis: 'doc', docId: docId ?? 0, nilaiPembayaran: nilai, currRate: rate || 1 };
			} else if (jenis === 'ACCOUNT') {
				const accountId = c.str('accountId');
				if (!lineId && !accountId) return fail(400, { error: 'Account ID# wajib dipilih.' });
				const nilai = amount(c, 'nilaiLain', 'Nilai Lain-Lain Rp.', true);
				if (typeof nilai === 'string') return fail(400, { error: nilai });
				input = { jenis: 'ACCOUNT', accountId, nilaiLain: nilai };
			} else return fail(400, { error: 'Jenis Dokumen wajib dipilih.' });
			return run('line', async () => {
				const r = await saveBayarLine(c.memberId, side, id, lineId, input);
				if (r === 'ok') return { success: true };
				if (r === 'invoice') return fail(400, { error: `Faktur tidak ada di daftar ${meta.docLabel.toLowerCase()} ${meta.party.toLowerCase()} ini.` });
				if (r === 'account') return fail(400, { error: 'Account ID# wajib dipilih dari daftar perkiraan.' });
				if (r === 'rate') return fail(400, { error: 'Rate Currency belum dimasukkan,periksa kembali' });
				return fail(404, { error: GONE });
			});
		},
		lineDelete: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const id = c.id('id');
			const lineId = c.id('lineId');
			if (!id || !lineId) return fail(400, { error: 'Data tidak valid.' });
			return run('line delete', async () => ((await deleteBayarLine(c.memberId, side, id, lineId)) ? { success: true } : fail(404, { error: GONE })));
		},
		/** "Approved Dokumen Pembayaran Piutang / Hutang". */
		approve: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const id = c.id('id');
			if (!id) return fail(400, { error: 'Data tidak valid.' });
			return run('approve', async () => {
				const r = await approveBayar(c.memberId, side, id, c.user);
				return r.ok ? { success: true, pesan: r.pesan } : fail(400, { error: r.pesan });
			});
		},
		/** "Un-Approved Dokumen Pembayaran Piutang / Hutang" — Administrators only, as in the old app. */
		unapprove: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			if (!c.isAdmin) return fail(403, { error: 'Hanya Administrator yang bisa Un-Approve pembayaran.' });
			const id = c.id('id');
			if (!id) return fail(400, { error: 'Data tidak valid.' });
			return run('unapprove', async () => {
				const r = await unapproveBayar(c.memberId, side, id, c.user);
				return r.ok ? { success: true, pesan: r.pesan } : fail(400, { error: r.pesan });
			});
		}
	};
}

/**
 * The forms' lookup windows: `?kind=kasbank`, `?kind=party`, `?kind=account` (GL perkiraan) and
 * `?kind=invoice&bayar=` (the draft payment's invoices).
 */
export const bayarLookup =
	(side: BayarSide): RequestHandler =>
	async ({ url, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const which = url.searchParams.get('kind');
		if (which === 'kasbank') return json(await listKasBank(memberId));
		if (which === 'party') return json(await listBayarParties(memberId, side));
		if (which === 'account') return json(await listBayarAccounts(memberId));
		if (which === 'invoice') {
			const id = Number(url.searchParams.get('bayar'));
			const rows = Number.isSafeInteger(id) && id > 0 ? await listBayarInvoices(memberId, side, id) : undefined;
			if (!rows) error(404, GONE);
			return json(rows);
		}
		error(400, 'Lookup tidak dikenal.');
	};

/** Every record of the tab under the grid's search, filters and sort, for Export. */
export const bayarExport =
	(side: BayarSide): RequestHandler =>
	async ({ url, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		return json((await listBayar(memberId, side, tabOf(url), parseExportParams(url))).rows);
	};
