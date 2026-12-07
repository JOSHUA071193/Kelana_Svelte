import { arapReportActions, loadArapReport } from '$lib/server/report-arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Report AR aging (COT ReportAR5.aspx) — see $lib/server/report-arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArapReport('ar', 'aging', url, locals);

export const actions: Actions = arapReportActions('ar', 'aging');
