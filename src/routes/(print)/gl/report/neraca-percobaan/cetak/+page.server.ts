import { loadGlReportPrint } from '$lib/server/report-gl-route';
import type { PageServerLoad } from './$types';

/** Print Laporan of /gl/report/neraca-percobaan, under its path so the same menu permission covers it. */
export const load: PageServerLoad = ({ locals }) => loadGlReportPrint('trial', locals);
