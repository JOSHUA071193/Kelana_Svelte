import { error, fail, json, type ActionFailure, type RequestHandler } from '@sveltejs/kit';
import { parseExportParams, parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { isMonth } from '$lib/server/repositories/report-purchase';
import {
	getGlPilihan,
	getLedgerSaldoAwal,
	glPerkiraanExists,
	listGlPerkiraan,
	listGlReport,
	listGlReportAll,
	saveGlPilihan
} from '$lib/server/repositories/report-gl';
import { GL_REPORT, type GlPilihan, type GlReport } from '$lib/types/report-gl';

/**
 * The server side of /gl/report/listing-jurnal, buku-besar and neraca-percobaan (COT ReportGL1-3):
 * every route passes its report.
 */

/** Buku Besar needs a picked perkiraan before it has anything to show. */
const ready = (report: GlReport, p: GlPilihan) => report !== 'ledger' || !!p.accountNo;

export async function loadGlReport(report: GlReport, url: URL, locals: App.Locals) {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const pilihan = await getGlPilihan(memberId, user);
	const empty = { rows: [], total: 0, page: 1, pageSize: 20, totalPages: 1, totals: {} };
	const [member, result, saldoAwal] = await Promise.all([
		getMemberInfo(memberId),
		ready(report, pilihan) ? listGlReport(memberId, report, pilihan, parseTableParams(url, '', 20)) : Promise.resolve(empty),
		report === 'ledger' && pilihan.accountNo ? getLedgerSaldoAwal(memberId, pilihan) : Promise.resolve(0)
	]);
	return { report, memberId, member, pilihan, ready: ready(report, pilihan), saldoAwal, result };
}

type ActionArgs = { request: Request; locals: App.Locals };
type Act = (args: ActionArgs) => Promise<ActionFailure<{ error: string }> | { success: true }>;

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** "Retrieve": the report's dialog, saved for the user like the old UPDATE aspnet_Users_Parameters. */
export function glReportActions(report: GlReport): Record<string, Act> {
	const def = GL_REPORT[report];
	return {
		pilih: async ({ request, locals }: ActionArgs) => {
			if (!locals.user) error(401);
			const form = await request.formData();
			const str = (k: string) => String(form.get(k) ?? '').trim();
			let values: Parameters<typeof saveGlPilihan>[1];
			if (def.params === 'periode') {
				const periode = str('periode');
				if (!isMonth(periode)) return fail(400, { error: 'Periode wajib diisi.' });
				values = { periode };
			} else {
				const tglStart = str('tglStart');
				const tglEnd = str('tglEnd');
				if (!isDate(tglStart)) return fail(400, { error: 'Mulai Tanggal wajib diisi.' });
				if (!isDate(tglEnd)) return fail(400, { error: 'Sampai Dengan wajib diisi.' });
				if (tglEnd < tglStart) return fail(400, { error: 'Sampai Dengan tidak boleh sebelum Mulai Tanggal.' });
				values = { tglStart, tglEnd };
				if (def.params === 'range-account') {
					const accountNo = str('accountNo');
					const memberId = await getMemberId(locals.user.username);
					if (!accountNo || !(await glPerkiraanExists(memberId, accountNo))) return fail(400, { error: 'Kode Perkiraan wajib dipilih.' });
					values.accountNo = accountNo;
				}
			}
			try {
				await saveGlPilihan(locals.user.username, values);
			} catch (err) {
				console.error(`[report gl ${report} pilih]`, err);
				return fail(500, { error: 'Gagal menyimpan ke database.' });
			}
			return { success: true };
		}
	};
}

/** Every row of the report under the grid's search, filters and sort, for Export. */
export const glReportExport =
	(report: GlReport): RequestHandler =>
	async ({ url, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const pilihan = await getGlPilihan(memberId, locals.user.username);
		if (!ready(report, pilihan)) return json([]);
		return json((await listGlReport(memberId, report, pilihan, parseExportParams(url))).rows);
	};

/** `?kind=account`: dropdown_GL_Perkiraan for Buku Besar's dialog. */
export const glReportLookup: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	if (url.searchParams.get('kind') !== 'account') error(400, 'Lookup tidak dikenal.');
	return json(await listGlPerkiraan(await getMemberId(locals.user.username)));
};

/** The print page (the old ReportViewer with rpt_gl_*.mrt): every row in the report's order. */
export async function loadGlReportPrint(report: GlReport, locals: App.Locals) {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const pilihan = await getGlPilihan(memberId, locals.user.username);
	if (!ready(report, pilihan)) error(404, 'Pilih kode perkiraan dulu di Buku Besar.');
	const [member, rows, saldoAwal] = await Promise.all([
		getMemberInfo(memberId),
		listGlReportAll(memberId, report, pilihan),
		report === 'ledger' ? getLedgerSaldoAwal(memberId, pilihan) : Promise.resolve(0)
	]);
	return { report, pilihan, memberName: member?.name ?? '', rows, saldoAwal };
}
