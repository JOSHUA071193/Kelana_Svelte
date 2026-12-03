import { loadTukarGulingCetak } from '$lib/server/tukar-guling-route';
import type { PageServerLoad } from './$types';

/** rpt_inv_form_TukarGulingMasuk.mrt. Under /inventory/tukar-guling-masuk so its menu permission covers it. */
export const load: PageServerLoad = ({ params, locals }) => loadTukarGulingCetak('masuk', params.id, locals);
