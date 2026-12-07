import { arapReportActions, loadArapReport } from '$lib/server/report-arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Report AP detail-mutasi (COT ReportAP4.aspx) — see $lib/server/report-arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArapReport('ap', 'detail', url, locals);

export const actions: Actions = arapReportActions('ap', 'detail');
