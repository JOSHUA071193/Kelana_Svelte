import { arapReportActions, loadArapReport } from '$lib/server/report-arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Report AR listing (COT ReportAR1.aspx) — see $lib/server/report-arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArapReport('ar', 'listing', url, locals);

export const actions: Actions = arapReportActions('ar', 'listing');
