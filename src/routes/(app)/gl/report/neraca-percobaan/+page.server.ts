import { glReportActions, loadGlReport } from '$lib/server/report-gl-route';
import type { Actions, PageServerLoad } from './$types';

/** Report GL neraca-percobaan (COT ReportGL3.aspx) — see $lib/server/report-gl-route. */
export const load: PageServerLoad = ({ url, locals }) => loadGlReport('trial', url, locals);

export const actions: Actions = glReportActions('trial');
