import { arapReportActions, loadArapReport } from '$lib/server/report-arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Report AP mutasi (COT ReportAP3.aspx) — see $lib/server/report-arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArapReport('ap', 'mutasi', url, locals);

export const actions: Actions = arapReportActions('ap', 'mutasi');
