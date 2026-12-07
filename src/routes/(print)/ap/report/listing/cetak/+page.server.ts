import { loadArapPrint } from '$lib/server/report-arap-route';
import type { PageServerLoad } from './$types';

/** Print Laporan of /ap/report/listing, under its path so the same menu permission covers it. */
export const load: PageServerLoad = ({ url, locals }) => loadArapPrint('ap', 'listing', url, locals);
