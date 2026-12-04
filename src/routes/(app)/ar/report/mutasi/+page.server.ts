import { arapReportActions, loadArapReport } from '$lib/server/report-arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Report AR mutasi (COT ReportAR2.aspx) — see $lib/server/report-arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArapReport('ar', 'mutasi', url, locals);

export const actions: Actions = arapReportActions('ar', 'mutasi');
