import { glStatementActions, loadGlStatement } from '$lib/server/report-gl-statement-route';
import type { Actions, PageServerLoad } from './$types';

/** Report GL neraca (COT ReportGL5.aspx) — see $lib/server/report-gl-statement-route. */
export const load: PageServerLoad = ({ url, locals }) => loadGlStatement('neraca', url, locals);

export const actions: Actions = glStatementActions('neraca');
