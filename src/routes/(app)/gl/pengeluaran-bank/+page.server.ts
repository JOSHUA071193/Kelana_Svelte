import { glActions, loadGl } from '$lib/server/gl-jurnal-route';
import type { Actions, PageServerLoad } from './$types';

/** GL05 Pengeluaran Bank — see $lib/server/gl-jurnal-route. */
export const load: PageServerLoad = ({ url, locals }) => loadGl('bankout', url, locals);

export const actions: Actions = glActions('bankout');
