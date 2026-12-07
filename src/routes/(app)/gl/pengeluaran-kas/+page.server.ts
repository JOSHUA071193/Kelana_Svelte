import { glActions, loadGl } from '$lib/server/gl-jurnal-route';
import type { Actions, PageServerLoad } from './$types';

/** GL03 Pengeluaran Kas — see $lib/server/gl-jurnal-route. */
export const load: PageServerLoad = ({ url, locals }) => loadGl('kasout', url, locals);

export const actions: Actions = glActions('kasout');
