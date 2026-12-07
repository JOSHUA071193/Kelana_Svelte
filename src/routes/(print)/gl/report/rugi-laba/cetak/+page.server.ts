import { loadGlStatementPrint } from '$lib/server/report-gl-statement-route';
import type { PageServerLoad } from './$types';

/** Print Laporan of /gl/report/rugi-laba, under its path so the same menu permission covers it. */
export const load: PageServerLoad = ({ locals }) => loadGlStatementPrint('rugilaba', locals);
