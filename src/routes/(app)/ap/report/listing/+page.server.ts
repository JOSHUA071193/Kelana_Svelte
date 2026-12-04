import { arapReportActions, loadArapReport } from '$lib/server/report-arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Report AP listing (COT ReportAP1.aspx) — see $lib/server/report-arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArapReport('ap', 'listing', url, locals);

export const actions: Actions = arapReportActions('ap', 'listing');
