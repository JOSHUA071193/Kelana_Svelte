import { loadGlReportPrint } from '$lib/server/report-gl-route';
import type { PageServerLoad } from './$types';

/** Print Laporan of /gl/report/buku-besar, under its path so the same menu permission covers it. */
export const load: PageServerLoad = ({ locals }) => loadGlReportPrint('ledger', locals);
