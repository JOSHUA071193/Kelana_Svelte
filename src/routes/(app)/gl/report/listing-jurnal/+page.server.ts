import { glReportActions, loadGlReport } from '$lib/server/report-gl-route';
import type { Actions, PageServerLoad } from './$types';

/** Report GL listing-jurnal (COT ReportGL1.aspx) — see $lib/server/report-gl-route. */
export const load: PageServerLoad = ({ url, locals }) => loadGlReport('listing', url, locals);

export const actions: Actions = glReportActions('listing');
