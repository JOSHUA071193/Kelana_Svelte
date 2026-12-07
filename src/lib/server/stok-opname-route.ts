import { error, fail, json, type ActionFailure, type RequestHandler } from '@sveltejs/kit';
import { parseExportParams, parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	clearSoLines,
	deleteStokOpname,
	getSoLookups,
	getStokOpname,
	insertStokOpname,
	listSoLines,
	listStokOpname,
	processStage,
	runSoProcess,
	saveSoFisik,
	updateStokOpname,
	type SoForm,
	type SoProcess
} from '$lib/server/repositories/stok-opname';
import type { SoStage, SoTab } from '$lib/types/stok-opname';

/**
 * The server side of /inventory/stok-opname/generate, /entry and /proses (Inventory241 / 242 /
 * 243): the same document at three stages, so the routes share this module and pass their stage.
 */

const tabOf = (url: URL): SoTab => (url.searchParams.get('tab') === 'history' ? 'history' : 'draft');

/** `?tab=draft|history`; `?so=` the document open in its form / detail. */
export async function loadStokOpname(stage: SoStage, url: URL, locals: App.Locals) {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const tab = tabOf(url);
	const [member, lookups, result] = await Promise.all([
		getMemberInfo(memberId),
		stage === 'generate' ? getSoLookups(memberId) : Promise.resolve({ divisi: [], prinsipal: [], gudang: [] }),
		listStokOpname(memberId, user, stage, tab, parseTableParams(url, '', 10))
	]);
	const idParam = Number(url.searchParams.get('so'));
	const selected = Number.isSafeInteger(idParam) && idParam > 0 ? await getStokOpname(memberId, user, stage, tab, idParam) : undefined;
	const lines = selected ? await listSoLines(memberId, user, idParam) : [];
	return { stage, memberId, member, tab, lookups, result, soId: selected?.id ?? null, selected: selected ?? null, lines };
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

const GONE = 'Dokumen ini tidak diketemukan, periksa kembali';

type ActionArgs = { request: Request; locals: App.Locals };
type Act = (args: ActionArgs) => Promise<ActionFailure<{ error: string }> | Record<string, unknown>>;

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[stok-opname ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

/** The old SQL actions of a stage; any other is refused. */
const proc = (stage: SoStage, p: SoProcess) => async ({ request, locals }: ActionArgs) => {
	if (processStage(p) !== stage) return fail(400, { error: 'Aksi tidak dikenal.' });
	const c = await context(request, locals);
	const id = c.id('id');
	if (!id) return fail(400, { error: 'Data tidak valid.' });
	return run(p, async () => {
		const r = await runSoProcess(c.memberId, c.user, id, p);
		return r.ok ? { success: true, pesan: r.pesan } : fail(400, { error: r.pesan });
	});
};

const lookups = async (memberId: number) => getSoLookups(memberId);

/** tOpname11 createForm1 (New and Edit). Reff and Keterangan upper case, as the old converters did. */
async function save({ request, locals }: ActionArgs) {
	const c = await context(request, locals);
	const tgl = c.str('tgl');
	if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl) || Number.isNaN(Date.parse(tgl))) return fail(400, { error: 'Tanggal Opname wajib diisi.' });
	const orderReff = c.str('orderReff').toUpperCase();
	if (!orderReff) return fail(400, { error: 'Reff. Opname# wajib diisi.' });
	if (orderReff.length > 25) return fail(400, { error: 'Reff. Opname# maksimal 25 karakter.' });
	const keterangan = (c.str('keterangan') || '-').toUpperCase();
	if (keterangan.length > 100) return fail(400, { error: 'Keterangan maksimal 100 karakter.' });
	const l = await lookups(c.memberId);
	const f: SoForm = { tgl, orderReff, keterangan, divisiId: c.str('divisiId'), prinsipalId: c.str('prinsipalId'), gudangId: c.str('gudangId') };
	if (!l.divisi.some((o) => o.value === f.divisiId)) return fail(400, { error: 'Divisi ID# wajib dipilih.' });
	if (!l.prinsipal.some((o) => o.value === f.prinsipalId)) return fail(400, { error: 'Prinsipal ID# wajib dipilih.' });
	if (!l.gudang.some((o) => o.value === f.gudangId)) return fail(400, { error: 'Untuk Gudang# wajib dipilih.' });

	const id = c.id('id');
	if (!id) return run('insert', async () => ({ success: true, id: await insertStokOpname(c.memberId, c.user, f) }));
	return run('update', async () => {
		const r = await updateStokOpname(c.memberId, c.user, id, f);
		if (r === 'ok') return { success: true, id: String(id) };
		if (r === 'locked') return fail(400, { error: 'Detail sudah digenerate: Divisi, Prinsipal dan Gudang tidak bisa diubah. Hapus dulu semua detail.' });
		return fail(404, { error: GONE });
	});
}

export function stokOpnameActions(stage: SoStage): Record<string, Act> {
	if (stage === 'generate') {
		return {
			save,
			delete: async ({ request, locals }: ActionArgs) => {
				const c = await context(request, locals);
				const id = c.id('id');
				if (!id) return fail(400, { error: 'Data tidak valid.' });
				return run('delete', async () => ((await deleteStokOpname(c.memberId, c.user, id)) ? { success: true } : fail(404, { error: GONE })));
			},
			/** tOpname12 "Delete All Data Detail". */
			clearLines: async ({ request, locals }: ActionArgs) => {
				const c = await context(request, locals);
				const id = c.id('id');
				if (!id) return fail(400, { error: 'Data tidak valid.' });
				return run('clear', async () => {
					const removed = await clearSoLines(c.memberId, c.user, id);
					return removed === null ? fail(404, { error: GONE }) : { success: true, removed };
				});
			},
			generateForm: proc(stage, 'generateForm'),
			approveForm: proc(stage, 'approveForm')
		};
	}
	if (stage === 'entry') {
		return {
			/** tOpname22's Qty Stok Fisik, sent as JSON [{ lineId, qty }]. */
			fisik: async ({ request, locals }: ActionArgs) => {
				const c = await context(request, locals);
				const id = c.id('id');
				if (!id) return fail(400, { error: 'Data tidak valid.' });
				let raw: unknown;
				try {
					raw = JSON.parse(c.str('entries') || '[]');
				} catch {
					return fail(400, { error: 'Data tidak valid.' });
				}
				if (!Array.isArray(raw) || raw.length === 0) return fail(400, { error: 'Tidak ada perubahan.' });
				const entries: { lineId: number; qty: number }[] = [];
				for (const e of raw as { lineId?: unknown; qty?: unknown }[]) {
					const lineId = Number(e?.lineId);
					const qty = Number(e?.qty);
					if (!Number.isSafeInteger(lineId) || lineId <= 0) return fail(400, { error: 'Data tidak valid.' });
					if (!Number.isFinite(qty) || qty < 0 || qty > 999_999_999_999 || Math.round(qty * 100) !== qty * 100)
						return fail(400, { error: 'Qty Stok Fisik harus angka 0 atau lebih, maksimal 2 desimal.' });
					entries.push({ lineId, qty });
				}
				return run('fisik', async () => {
					const changed = await saveSoFisik(c.memberId, c.user, id, entries);
					return changed === null ? fail(404, { error: GONE }) : { success: true, changed };
				});
			},
			approveFisik: proc(stage, 'approveFisik')
		};
	}
	return { stokAkhir: proc(stage, 'stokAkhir'), approveAdjustment: proc(stage, 'approveAdjustment') };
}

/** Every record of the tab under the grid's search, filters and sort, for Export. */
export const stokOpnameExport =
	(stage: SoStage): RequestHandler =>
	async ({ url, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		return json((await listStokOpname(memberId, locals.user.username, stage, tabOf(url), parseExportParams(url))).rows);
	};
