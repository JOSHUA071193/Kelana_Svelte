import { error, fail, json, type ActionFailure, type RequestHandler } from '@sveltejs/kit';
import { parseExportParams, parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	approveNota,
	deleteNota,
	getNotaLookups,
	insertNota,
	isDuplicateDraft,
	listNota,
	listNotaAccounts,
	listNotaParties,
	notaAccountExists,
	notaPartyExists,
	updateNota,
	type NotaValues
} from '$lib/server/repositories/nota';
import { NOTA_KIND, type NotaKind, type NotaTab } from '$lib/types/nota';

/**
 * The server side of /ar/nota-debet, /ar/nota-kredit, /ap/nota-debet and /ap/nota-kredit: the
 * same nota on tAR_TRANS or tAP_TRANS, so the routes share this module and pass their kind.
 */

const tabOf = (url: URL): NotaTab => (url.searchParams.get('tab') === 'history' ? 'history' : 'draft');

/** `?tab=draft|history`. */
export async function loadNota(kind: NotaKind, url: URL, locals: App.Locals) {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab = tabOf(url);
	const [member, lookups, result] = await Promise.all([
		getMemberInfo(memberId),
		getNotaLookups(memberId),
		listNota(memberId, kind, tab, parseTableParams(url, '', 10))
	]);
	return { kind, memberId, member, tab, lookups, result };
}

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

type Ctx = Awaited<ReturnType<typeof context>>;
type ActionArgs = { request: Request; locals: App.Locals };
type Act = (args: ActionArgs) => Promise<ActionFailure<{ error: string }> | Record<string, unknown>>;

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[nota ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Dokumen tidak ditemukan atau sudah di-approve.';
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

function number(c: Ctx, key: string, label: string, max: number): number | string {
	const raw = c.str(key);
	const v = raw === '' ? 0 : Number(raw);
	if (!Number.isFinite(v) || v < 0) return `${label} harus angka 0 atau lebih.`;
	if (v > max) return `${label} terlalu besar.`;
	return Math.round(v * 100) / 100;
}

/** The form's fields; Order Reff, Bukti Reff and Keterangan upper case as the old converters did. */
async function parseValues(c: Ctx): Promise<NotaValues | string> {
	const tgl = c.str('tgl');
	if (!isDate(tgl)) return 'Tanggal wajib diisi.';
	const tglJthTempo = c.str('tglJthTempo');
	if (!isDate(tglJthTempo)) return 'Tgl Jatuh Tempo wajib diisi.';
	const orderReff = c.str('orderReff').toUpperCase();
	if (!orderReff) return 'Order Reff# wajib diisi.';
	const buktiReff = c.str('buktiReff').toUpperCase();
	if (!buktiReff) return 'Bukti Reff# wajib diisi.';
	if (orderReff.length > 25 || buktiReff.length > 25) return 'Order Reff# dan Bukti Reff# maksimal 25 karakter.';
	const ppn = number(c, 'ppn', '% PPN', 100);
	if (typeof ppn === 'string') return ppn;
	const totalKotor = number(c, 'totalKotor', 'Total Kotor', 9_999_999_999_999);
	if (typeof totalKotor === 'string') return totalKotor;
	const totalPotongan = number(c, 'totalPotongan', 'Total Potongan', 9_999_999_999_999);
	if (typeof totalPotongan === 'string') return totalPotongan;
	const keterangan = c.str('keterangan').toUpperCase();
	if (!keterangan) return 'Keterangan wajib diisi.';
	if (keterangan.length > 100) return 'Keterangan maksimal 100 karakter.';
	const accountId = c.str('accountId');
	if (!accountId || !(await notaAccountExists(c.memberId, accountId))) return 'Account ID# wajib dipilih dari daftar perkiraan.';
	return { tgl, tglJthTempo, orderReff, buktiReff, ppn, totalKotor, totalPotongan, accountId, keterangan };
}

export function notaActions(kind: NotaKind): Record<string, Act> {
	const party = NOTA_KIND[kind].party;
	return {
		save: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const v = await parseValues(c);
			if (typeof v === 'string') return fail(400, { error: v });
			const id = c.id('id');
			if (id) return run('update', async () => ((await updateNota(c.memberId, kind, id, v, c.user)) ? { success: true, id: String(id) } : fail(404, { error: GONE })));
			const partyId = c.str('partyId');
			if (!partyId || !(await notaPartyExists(c.memberId, kind, partyId))) return fail(400, { error: `${party} ID# wajib dipilih.` });
			const currId = c.str('currId');
			if (!(await getNotaLookups(c.memberId)).currencies.includes(currId)) return fail(400, { error: 'Curr. ID# wajib dipilih.' });
			try {
				return { success: true, id: await insertNota(c.memberId, kind, partyId, currId, v, c.user) };
			} catch (err) {
				// As in the old app: tAR_TRANS allows one unapproved AR draft (BuktiID '-') at a time.
				if (isDuplicateDraft(err))
					return fail(409, {
						error: 'Masih ada dokumen AR (Uang Muka / Nota Debet / Nota Kredit) yang belum di-approve. Approve atau hapus dulu dokumen itu.'
					});
				console.error('[nota insert]', err);
				return fail(500, { error: 'Gagal menyimpan ke database.' });
			}
		},
		delete: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const id = c.id('id');
			if (!id) return fail(400, { error: 'Data tidak valid.' });
			return run('delete', async () => ((await deleteNota(c.memberId, kind, id)) ? { success: true } : fail(404, { error: GONE })));
		},
		/** "Approved Dokumen Nota Debet / Kredit". */
		approve: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const id = c.id('id');
			if (!id) return fail(400, { error: 'Data tidak valid.' });
			return run('approve', async () => {
				const r = await approveNota(c.memberId, kind, id, c.user);
				return r.ok ? { success: true, pesan: r.pesan } : fail(400, { error: r.pesan });
			});
		}
	};
}

/** The form's lookup windows: `?kind=party` (customers / suppliers) and `?kind=account` (GL perkiraan). */
export const notaLookup =
	(kind: NotaKind): RequestHandler =>
	async ({ url, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const which = url.searchParams.get('kind');
		if (which === 'party') return json(await listNotaParties(memberId, kind));
		if (which === 'account') return json(await listNotaAccounts(memberId));
		error(400, 'Lookup tidak dikenal.');
	};

/** Every record of the tab under the grid's search, filters and sort, for Export. */
export const notaExport =
	(kind: NotaKind): RequestHandler =>
	async ({ url, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		return json((await listNota(memberId, kind, tabOf(url), parseExportParams(url))).rows);
	};
