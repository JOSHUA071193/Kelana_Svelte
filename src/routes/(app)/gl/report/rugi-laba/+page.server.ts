import { glStatementActions, loadGlStatement } from '$lib/server/report-gl-statement-route';
import type { Actions, PageServerLoad } from './$types';

/** Report GL rugi-laba (COT ReportGL4.aspx) — see $lib/server/report-gl-statement-route. */
export const load: PageServerLoad = ({ url, locals }) => loadGlStatement('rugilaba', url, locals);

export const actions: Actions = glStatementActions('rugilaba');
