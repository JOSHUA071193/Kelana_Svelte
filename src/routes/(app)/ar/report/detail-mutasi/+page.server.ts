import { arapReportActions, loadArapReport } from '$lib/server/report-arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Report AR detail-mutasi (COT ReportAR4.aspx) — see $lib/server/report-arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArapReport('ar', 'detail', url, locals);

export const actions: Actions = arapReportActions('ar', 'detail');
