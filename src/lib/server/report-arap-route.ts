import { error, fail, json, type ActionFailure, type RequestHandler } from '@sveltejs/kit';
import { parseExportParams, parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { isMonth } from '$lib/server/repositories/report-purchase';
import {
	arapPartyExists,
	getArapPilihan,
	getKartuSaldoAwal,
	listArapParties,
	listArapReport,
	listArapReportAll,
	saveArapPilihan
} from '$lib/server/repositories/report-arap';
import { reportDef, type ArapDataset, type ArapPilihan, type ArapReport, type ArapSide } from '$lib/types/report-arap';

/**
 * The server side of /ar/report/* and /ap/report/* (COT ReportAR1-5 / ReportAP1-5): every route
 * passes its side and report. `?tab=` picks the Listing's dataset (transaksi | pembayaran).
 */

const datasetOf = (report: ArapReport, side: ArapSide, url: URL): ArapDataset => {
	const list = reportDef(side, report).datasets;
	const tab = url.searchParams.get('tab') as ArapDataset | null;
	return tab && list.includes(tab) ? tab : list[0];
};

/** Kartu needs a picked customer / supplier before it has anything to show. */
const ready = (report: ArapReport, p: ArapPilihan) => report !== 'kartu' || !!p.partyId;

export async function loadArapReport(side: ArapSide, report: ArapReport, url: URL, locals: App.Locals) {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const dataset = datasetOf(report, side, url);
	const pilihan = await getArapPilihan(memberId, side, user);
	const empty = { rows: [], total: 0, page: 1, pageSize: 20, totalPages: 1, totals: {} };
	const [member, result, saldoAwal] = await Promise.all([
		getMemberInfo(memberId),
		ready(report, pilihan) ? listArapReport(memberId, side, dataset, pilihan, parseTableParams(url, '', 20)) : Promise.resolve(empty),
		report === 'kartu' && pilihan.partyId ? getKartuSaldoAwal(memberId, side, pilihan) : Promise.resolve(0)
	]);
	return { side, report, dataset, memberId, member, pilihan, ready: ready(report, pilihan), saldoAwal, result };
}

type ActionArgs = { request: Request; locals: App.Locals };
type Act = (args: ActionArgs) => Promise<ActionFailure<{ error: string }> | { success: true }>;

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** "Retrieve": the report's dialog, saved for the user like the old UPDATE aspnet_Users_Parameters. */
export function arapReportActions(side: ArapSide, report: ArapReport): Record<string, Act> {
	const def = reportDef(side, report);
	return {
		pilih: async ({ request, locals }: ActionArgs) => {
			if (!locals.user) error(401);
			const form = await request.formData();
			const str = (k: string) => String(form.get(k) ?? '').trim();
			let values: Parameters<typeof saveArapPilihan>[2];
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
				if (def.params === 'range-party') {
					const partyId = str('partyId');
					const memberId = await getMemberId(locals.user.username);
					const label = side === 'ar' ? 'Cust.ID#' : 'Supplier ID#';
					if (!partyId || !(await arapPartyExists(memberId, side, partyId))) return fail(400, { error: `${label} wajib dipilih.` });
					values.partyId = partyId;
				}
			}
			try {
				await saveArapPilihan(side, locals.user.username, values);
			} catch (err) {
				console.error(`[report ${side} ${report} pilih]`, err);
				return fail(500, { error: 'Gagal menyimpan ke database.' });
			}
			return { success: true };
		}
	};
}

/** Every row of the dataset under the grid's search, filters and sort, for Export. */
export const arapReportExport =
	(side: ArapSide, report: ArapReport): RequestHandler =>
	async ({ url, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const pilihan = await getArapPilihan(memberId, side, locals.user.username);
		if (!ready(report, pilihan)) return json([]);
		return json((await listArapReport(memberId, side, datasetOf(report, side, url), pilihan, parseExportParams(url))).rows);
	};

/** `?kind=party`: dropdown_AR_Customer / dropdown_AP_Supplier for Kartu's dialog. */
export const arapReportLookup =
	(side: ArapSide): RequestHandler =>
	async ({ url, locals }) => {
		if (!locals.user) error(401);
		if (url.searchParams.get('kind') !== 'party') error(400, 'Lookup tidak dikenal.');
		return json(await listArapParties(await getMemberId(locals.user.username), side));
	};

/** The print page (the old ReportViewer with rpt_*.mrt): every row in the report's order. */
export async function loadArapPrint(side: ArapSide, report: ArapReport, url: URL, locals: App.Locals) {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const pilihan = await getArapPilihan(memberId, side, locals.user.username);
	if (!ready(report, pilihan)) error(404, `Pilih ${side === 'ar' ? 'customer' : 'supplier'} dulu di ${reportDef(side, report).title}.`);
	const dataset = datasetOf(report, side, url);
	const [member, rows, saldoAwal] = await Promise.all([
		getMemberInfo(memberId),
		listArapReportAll(memberId, side, dataset, pilihan),
		report === 'kartu' ? getKartuSaldoAwal(memberId, side, pilihan) : Promise.resolve(0)
	]);
	return { side, report, dataset, pilihan, memberName: member?.name ?? '', rows, saldoAwal };
}
