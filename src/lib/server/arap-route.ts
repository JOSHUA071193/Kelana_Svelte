import { error, fail, json, type ActionFailure, type RequestHandler } from '@sveltejs/kit';
import { parseExportParams, parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	approveArap,
	deleteArap,
	getArapAccount,
	insertArap,
	listArap,
	listArapAccounts,
	updateArap,
	type ArapValues
} from '$lib/server/repositories/arap';
import { ARAP_KIND, type ArapKind, type ArapTab } from '$lib/types/arap';

/**
 * The server side of /ar/penjualan, /ar/retur, /ap/pembelian and /ap/retur: the same `ARAP`
 * document for a different account type and TipeDokumen, so the routes share this module.
 */

const tabOf = (url: URL): ArapTab => (url.searchParams.get('tab') === 'history' ? 'history' : 'draft');

/** `?tab=draft|history`. */
export async function loadArap(kind: ArapKind, url: URL, locals: App.Locals) {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab = tabOf(url);
	const [member, result] = await Promise.all([getMemberInfo(memberId), listArap(memberId, kind, tab, parseTableParams(url, '', 10))]);
	return { kind, memberId, member, tab, result };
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
		console.error(`[arap ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Dokumen tidak ditemukan atau sudah di-approve.';
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const MAX_AMOUNT = 9_999_999_999_999;

function amount(c: Ctx, key: string, label: string): number | string {
	const raw = c.str(key);
	const v = raw === '' ? 0 : Number(raw);
	if (!Number.isFinite(v) || v < 0) return `${label} harus angka 0 atau lebih.`;
	if (v > MAX_AMOUNT) return `${label} terlalu besar.`;
	return Math.round(v * 100) / 100;
}

/** The form's fields; No Bukti, No Pajak and Keterangan upper case as the old converters did. */
function parseValues(kind: ArapKind, c: Ctx): ArapValues | string {
	const tanggal = c.str('tanggal');
	if (!isDate(tanggal)) return 'Tanggal wajib diisi.';
	const label = ARAP_KIND[kind].noBuktiLabel.replace('#', '');
	const noBukti = c.str('noBukti').toUpperCase();
	if (!noBukti) return `${label} wajib diisi.`;
	if (noBukti.length > 25) return `${label} maksimal 25 karakter.`;
	const keterangan = c.str('keterangan').toUpperCase();
	if (!keterangan) return 'Keterangan wajib diisi.';
	if (keterangan.length > 250) return 'Keterangan maksimal 250 karakter.';
	const dpp = amount(c, 'dpp', 'DPP');
	if (typeof dpp === 'string') return dpp;
	const ppn = amount(c, 'ppn', 'PPN');
	if (typeof ppn === 'string') return ppn;
	// No Pajak is asked only when there is PPN; otherwise it keeps the old default '-'.
	const noPajak = ppn === 0 ? c.str('noPajak').toUpperCase() || '-' : c.str('noPajak').toUpperCase();
	if (!noPajak) return 'No Pajak# wajib diisi bila ada PPN.';
	if (noPajak.length > 25) return 'No Pajak# maksimal 25 karakter.';
	return { tanggal, noBukti, keterangan, dpp, ppn, noPajak };
}

export function arapActions(kind: ArapKind): Record<string, Act> {
	const party = ARAP_KIND[kind].party;
	return {
		save: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const v = parseValues(kind, c);
			if (typeof v === 'string') return fail(400, { error: v });
			const id = c.id('id');
			if (id) return run('update', async () => ((await updateArap(c.memberId, kind, id, v, c.user)) ? { success: true, id: String(id) } : fail(404, { error: GONE })));
			const accountNo = c.str('accountNo');
			if (!accountNo || !(await getArapAccount(c.memberId, kind, accountNo))) return fail(400, { error: `Kode ${party}# wajib dipilih.` });
			return run('insert', async () => ({ success: true, id: await insertArap(c.memberId, kind, accountNo, v, c.user) }));
		},
		delete: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const id = c.id('id');
			if (!id) return fail(400, { error: 'Data tidak valid.' });
			return run('delete', async () => ((await deleteArap(c.memberId, kind, id)) ? { success: true } : fail(404, { error: GONE })));
		},
		/** "Approved". */
		approve: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const id = c.id('id');
			if (!id) return fail(400, { error: 'Data tidak valid.' });
			return run('approve', async () => ((await approveArap(c.memberId, kind, id)) ? { success: true } : fail(404, { error: GONE })));
		}
	};
}

/** The account lookup window (dropdown_AR_Customer / dropdown_AP_Supplier). */
export const arapLookup =
	(kind: ArapKind): RequestHandler =>
	async ({ locals }) => {
		if (!locals.user) error(401);
		return json(await listArapAccounts(await getMemberId(locals.user.username), kind));
	};

/** Every record of the tab under the grid's search, filters and sort, for Export. */
export const arapExport =
	(kind: ArapKind): RequestHandler =>
	async ({ url, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		return json((await listArap(memberId, kind, tabOf(url), parseExportParams(url))).rows);
	};
