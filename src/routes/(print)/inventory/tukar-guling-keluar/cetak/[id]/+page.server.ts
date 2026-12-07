import { loadTukarGulingCetak } from '$lib/server/tukar-guling-route';
import type { PageServerLoad } from './$types';

/** rpt_inv_form_TukarGulingKeluar.mrt. Under /inventory/tukar-guling-keluar so its menu permission covers it. */
export const load: PageServerLoad = ({ params, locals }) => loadTukarGulingCetak('keluar', params.id, locals);
