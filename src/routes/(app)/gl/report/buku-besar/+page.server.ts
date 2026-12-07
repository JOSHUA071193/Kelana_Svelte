import { glReportActions, loadGlReport } from '$lib/server/report-gl-route';
import type { Actions, PageServerLoad } from './$types';

/** Report GL buku-besar (COT ReportGL2.aspx) — see $lib/server/report-gl-route. */
export const load: PageServerLoad = ({ url, locals }) => loadGlReport('ledger', url, locals);

export const actions: Actions = glReportActions('ledger');
