import { error, fail, type ActionFailure } from '@sveltejs/kit';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { isMonth } from '$lib/server/repositories/report-purchase';
import { getGlPilihan, glPerkiraanExists, saveGlPilihan } from '$lib/server/repositories/report-gl';
import {
	computeStatement,
	deleteDesignDetail,
	deleteDesignLine,
	listDesignDetails,
	listDesignLines,
	nextUrut,
	saveDesignDetail,
	saveDesignLine
} from '$lib/server/repositories/report-gl-statement';
import { FORMULA, LINE_TIPE, type GlFormula, type GlLineTipe, type GlStatement } from '$lib/types/report-gl';

/**
 * The server side of /gl/report/rugi-laba and /gl/report/neraca (COT ReportGL4-5): `?tab=report`
 * (the statement for the saved Periode) or `designer` (its lines; `?line=` the one whose perkiraan
 * show below).
 */

export type GlStatementTab = 'report' | 'designer';

export async function loadGlStatement(kind: GlStatement, url: URL, locals: App.Locals) {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const tab: GlStatementTab = url.searchParams.get('tab') === 'designer' ? 'designer' : 'report';
	const pilihan = await getGlPilihan(memberId, user);
	const member = await getMemberInfo(memberId);
	if (tab === 'report') {
		return { kind, tab, memberId, member, pilihan, rows: await computeStatement(memberId, kind, pilihan.periode), lines: [], urutBaru: 0, line: null, details: [] };
	}
	const [lines, urutBaru] = await Promise.all([listDesignLines(kind), nextUrut(kind)]);
	const lineParam = Number(url.searchParams.get('line'));
	const line = lines.find((l) => l.lineId === lineParam) ?? null;
	const details = line ? await listDesignDetails(kind, memberId, line.lineId) : [];
	return { kind, tab, memberId, member, pilihan, rows: [], lines, urutBaru, line, details };
}

type ActionArgs = { request: Request; locals: App.Locals };
type Act = (args: ActionArgs) => Promise<ActionFailure<{ error: string }> | Record<string, unknown>>;

const GONE = 'Baris tidak ditemukan; mungkin sudah dihapus.';
const TIPES = LINE_TIPE.map((t) => t.value as string);
const FORMULAS = FORMULA.map((f) => f.value as string);

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[report gl ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const str = (k: string) => String(form.get(k) ?? '').trim();
	const id = (k: string) => {
		const v = Number(str(k));
		return Number.isSafeInteger(v) && v > 0 ? v : null;
	};
	return { user: locals.user.username, str, id };
}

export function glStatementActions(kind: GlStatement): Record<string, Act> {
	return {
		/** "Get Periode" (dialog_periode). */
		pilih: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const periode = c.str('periode');
			if (!isMonth(periode)) return fail(400, { error: 'Periode wajib diisi.' });
			return run(`${kind} pilih`, async () => {
				await saveGlPilihan(c.user, { periode });
				return { success: true };
			});
		},
		lineSave: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const urut = Number(c.str('urut'));
			if (!c.str('urut') || !Number.isSafeInteger(urut) || urut < 0 || urut > 2_000_000_000) return fail(400, { error: 'Urut harus bilangan bulat 0 atau lebih.' });
			const keterangan = c.str('keterangan');
			if (keterangan.length > 150) return fail(400, { error: 'Keterangan maksimal 150 karakter.' });
			const tipe = c.str('tipe');
			if (!TIPES.includes(tipe)) return fail(400, { error: 'Tipe wajib dipilih.' });
			const f = ['formula1', 'formula2', 'formula3'].map((k) => c.str(k));
			if (f.some((v) => !FORMULAS.includes(v))) return fail(400, { error: 'T1, T2 dan T3 wajib dipilih.' });
			const values = {
				urut,
				statusShow: c.str('statusShow') === '1',
				keterangan,
				tipe: tipe as GlLineTipe,
				formula1: f[0] as GlFormula,
				formula2: f[1] as GlFormula,
				formula3: f[2] as GlFormula
			};
			const lineId = c.id('lineId');
			return run(`${kind} line`, async () => {
				const r = await saveDesignLine(kind, lineId, values);
				if (r === 'gone') return fail(404, { error: GONE });
				return { success: true, lineId: r === 'ok' ? lineId : r.id };
			});
		},
		lineDelete: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const lineId = c.id('lineId');
			if (!lineId) return fail(400, { error: 'Data tidak valid.' });
			return run(`${kind} line delete`, async () => ((await deleteDesignLine(kind, lineId)) ? { success: true } : fail(404, { error: GONE })));
		},
		detailSave: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const lineId = c.id('lineId');
			if (!lineId) return fail(400, { error: 'Data tidak valid.' });
			const accountNo = c.str('accountNo');
			const memberId = await getMemberId(c.user);
			if (!accountNo || !(await glPerkiraanExists(memberId, accountNo))) return fail(400, { error: 'Account No wajib dipilih.' });
			const pengali = c.str('statusPengali');
			if (pengali !== '1' && pengali !== '-1') return fail(400, { error: 'Saldo Normal wajib dipilih.' });
			return run(`${kind} detail`, async () => {
				const r = await saveDesignDetail(kind, lineId, c.id('id'), { accountNo, statusPengali: pengali === '1' ? 1 : -1 });
				if (r === 'ok') return { success: true };
				if (r === 'gone') return fail(404, { error: GONE });
				return fail(400, { error: r.error });
			});
		},
		detailDelete: async ({ request, locals }: ActionArgs) => {
			const c = await context(request, locals);
			const lineId = c.id('lineId');
			const id = c.id('id');
			if (!lineId || !id) return fail(400, { error: 'Data tidak valid.' });
			return run(`${kind} detail delete`, async () => ((await deleteDesignDetail(kind, lineId, id)) ? { success: true } : fail(404, { error: GONE })));
		}
	};
}

/** The print page: the statement for the saved Periode. */
export async function loadGlStatementPrint(kind: GlStatement, locals: App.Locals) {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const pilihan = await getGlPilihan(memberId, locals.user.username);
	const [member, rows] = await Promise.all([getMemberInfo(memberId), computeStatement(memberId, kind, pilihan.periode)]);
	return { kind, periode: pilihan.periode, memberName: member?.name ?? '', rows };
}
