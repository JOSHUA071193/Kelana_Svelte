import { glActions, loadGl } from '$lib/server/gl-jurnal-route';
import type { Actions, PageServerLoad } from './$types';

/** GL04 Penerimaan Bank — see $lib/server/gl-jurnal-route. */
export const load: PageServerLoad = ({ url, locals }) => loadGl('bankin', url, locals);

export const actions: Actions = glActions('bankin');
