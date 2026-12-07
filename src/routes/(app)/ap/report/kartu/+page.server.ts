import { arapReportActions, loadArapReport } from '$lib/server/report-arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Report AP kartu (COT ReportAP2.aspx) — see $lib/server/report-arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArapReport('ap', 'kartu', url, locals);

export const actions: Actions = arapReportActions('ap', 'kartu');
