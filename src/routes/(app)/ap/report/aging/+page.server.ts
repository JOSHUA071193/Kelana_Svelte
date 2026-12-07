import { arapReportActions, loadArapReport } from '$lib/server/report-arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Report AP aging (COT ReportAP5.aspx) — see $lib/server/report-arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArapReport('ap', 'aging', url, locals);

export const actions: Actions = arapReportActions('ap', 'aging');
