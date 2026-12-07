import { error, fail, json, type ActionFailure, type RequestHandler } from '@sveltejs/kit';
import { parseExportParams, parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	approveGl,
	defaultKasBank,
	deleteGl,
	deleteGlLine,
	getGl,
	getGlFlags,
	insertGl,
	listCostAccounts,
	listGl,
	listGlAccounts,
	listGlLines,
	listGlParties,
	listGlSisa,
	listKasBankAccounts,
	listLawan,
	saveGlLine,
	updateGl,
	type GlValues
} from '$lib/server/repositories/gl-jurnal';
import { GL, type GlKind, type GlTab } from '$lib/types/gl-jurnal';

/**
 * The server side of the five G/L journal pages (GL01-05): Jurnal Memorial and Penerimaan /
 * Pengeluaran Kas / Bank share their table and rules, so every route passes its kind.
 */

const tabOf = (url: URL): GlTab => (url.searchParams.get('tab') === 'history' ? 'history' : 'draft');

/** `?tab=draft|history`; `?jurnal=` the journal open in its detail popup. */
export async function loadGl(kind: GlKind, url: URL, locals: App.Locals) {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab = tabOf(url);
	const [member, result, flags, defaultAccount] = await Promise.all([
		getMemberInfo(memberId),
		listGl(memberId, kind, tab, parseTableParams(url, '', 20)),
		getGlFlags(memberId),
		tab === 'draft' ? defaultKasBank(memberId, kind) : Promise.resolve(null)
	]);
	const idParam = Number(url.searchParams.get('jurnal'));
	const selected = Number.isSafeInteger(idParam) && idParam > 0 ? await getGl(memberId, kind, tab, idParam) : undefined;
	const lines = selected ? await listGlLines(memberId, kind, idParam) : [];
	return { kind, memberId, member, tab, result, flags, defaultAccount, jurnalId: selected?.id ?? null, selected: selected ?? null, lines };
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
		console.error(`[jurnal gl ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Jurnal tidak ditemukan atau sudah di-approve.';
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const MAX = 9_999_999_999_999;

/** A typed amount: 2 decimals; `negative` allows below 0. */
function amount(c: Ctx, key: string, label: string, negative = false): number | string {
	const raw = c.str(key);
	const v = raw === '' ? 0 : Number(raw);
	if (!Number.isFinite(v) || (!negative && v < 0)) return `${label} harus angka${negative ? '' : ' 0 atau lebih'}.`;
	if (Math.abs(v) > MAX) return `${label} terlalu besar.`;
	return Math.round(v * 100) / 100;
}

function parseValues(kind: GlKind, c: Ctx): GlValues | string {
	const tgl = c.str('tgl');
	if (!isDate(tgl)) return 'Tanggal wajib diisi.';
	const keterangan = c.str('keterangan');
	if (!keterangan) return 'Keterangan wajib diisi.';
	if (keterangan.length > 250) return 'Keterangan maksimal 250 karakter.';
	if (!GL[kind].dir) return { tgl, keterangan, nilai: 0, rateRp: 1, lawanId: '' };
	const nilai = amount(c, 'nilai', GL[kind].nilaiLabel);
	if (typeof nilai === 'string') return nilai;
	const rateRp = amount(c, 'rateRp', 'Rate Rp.');
	if (typeof rateRp === 'string') return rateRp;
	return { tgl, keterangan, nilai, rateRp: rateRp || 1, lawanId: c.str('lawanId') };
}

export function glActions(kind: GlKind): Record<string, Act> {
	return {
		save: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const v = parseValues(kind, c);
			if (typeof v === 'string') return fail(400, { error: v });
			const id = c.id('id');
			return run(id ? 'update' : 'insert', async () => {
				const r = id
					? await updateGl(c.memberId, kind, id, v, c.user)
					: await insertGl(c.memberId, kind, { jenisTransaksi: c.str('jenisTransaksi'), accountId: c.str('accountId'), partyId: c.str('partyId') }, v, c.user);
				if (r === 'gone') return fail(404, { error: GONE });
				if (r === 'ok') return { success: true, id: String(id) };
				if ('error' in r) return fail(400, { error: r.error });
				return { success: true, id: r.id };
			});
		},
		delete: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const id = c.id('id');
			if (!id) return fail(400, { error: 'Data tidak valid.' });
			return run('delete', async () => ((await deleteGl(c.memberId, kind, id)) ? { success: true } : fail(404, { error: GONE })));
		},
		lineSave: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const id = c.id('id');
			if (!id) return fail(400, { error: 'Data tidak valid.' });
			const accountId = c.str('accountId');
			if (!accountId) return fail(400, { error: 'Account# wajib dipilih.' });
			const debet = amount(c, 'debet', 'Debet');
			if (typeof debet === 'string') return fail(400, { error: debet });
			const kredit = amount(c, 'kredit', 'Kredit');
			if (typeof kredit === 'string') return fail(400, { error: kredit });
			const rateRp = amount(c, 'rateRp', 'Rate Rp.');
			if (typeof rateRp === 'string') return fail(400, { error: rateRp });
			const nilaiPembayaran = amount(c, 'nilaiPembayaran', 'Nilai Penyelesaian', true);
			if (typeof nilaiPembayaran === 'string') return fail(400, { error: nilaiPembayaran });
			const keterangan = c.str('keterangan');
			if (keterangan.length > 250) return fail(400, { error: 'Keterangan maksimal 250 karakter.' });
			const input = { accountId, debet, kredit, rateRp: rateRp || 1, keterangan, cc: c.str('cc'), cf: c.str('cf'), docId: c.id('docId') ?? 0, nilaiPembayaran };
			return run('line', async () => {
				const r = await saveGlLine(c.memberId, kind, id, c.id('lineId'), input, c.user);
				if (r === 'ok') return { success: true };
				if (r === 'gone') return fail(404, { error: GONE });
				return fail(400, { error: r.error });
			});
		},
		lineDelete: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const id = c.id('id');
			const lineId = c.id('lineId');
			if (!id || !lineId) return fail(400, { error: 'Data tidak valid.' });
			return run('line delete', async () => ((await deleteGlLine(c.memberId, kind, id, lineId)) ? { success: true } : fail(404, { error: GONE })));
		},
		/** "Approved" — "Yakin data ini mau di-proses ?". */
		approve: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const id = c.id('id');
			if (!id) return fail(400, { error: 'Data tidak valid.' });
			return run('approve', async () => {
				const r = await approveGl(c.memberId, kind, id, c.user);
				return r.ok ? { success: true, pesan: r.pesan } : fail(400, { error: r.pesan });
			});
		}
	};
}

/**
 * The forms' lookup windows: `?kind=kasbank` (the page's KAS / BANK accounts), `lawan&curr=`,
 * `party`, `account` (GL perkiraan), `cc`, `cf` and `sisa&jurnal=` (the draft's open invoices).
 */
export const glLookup =
	(kind: GlKind): RequestHandler =>
	async ({ url, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const which = url.searchParams.get('kind');
		if (which === 'kasbank') return json(await listKasBankAccounts(memberId, kind));
		if (which === 'lawan') return json(await listLawan(memberId, url.searchParams.get('curr') || 'RP'));
		if (which === 'party') return json(await listGlParties(memberId, kind));
		if (which === 'account') return json(await listGlAccounts(memberId, kind));
		if (which === 'cc' || which === 'cf') return json(await listCostAccounts(memberId, which === 'cc' ? 'CC' : 'CF'));
		if (which === 'sisa') {
			const id = Number(url.searchParams.get('jurnal'));
			const rows = Number.isSafeInteger(id) && id > 0 ? await listGlSisa(memberId, kind, id) : undefined;
			if (!rows) error(404, GONE);
			return json(rows);
		}
		error(400, 'Lookup tidak dikenal.');
	};

/** Every record of the tab under the grid's search, filters and sort, for Export. */
export const glExport =
	(kind: GlKind): RequestHandler =>
	async ({ url, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		return json((await listGl(memberId, kind, tabOf(url), parseExportParams(url))).rows);
	};
