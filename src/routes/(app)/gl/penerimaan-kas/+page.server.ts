import { glActions, loadGl } from '$lib/server/gl-jurnal-route';
import type { Actions, PageServerLoad } from './$types';

/** GL02 Penerimaan Kas — see $lib/server/gl-jurnal-route. */
export const load: PageServerLoad = ({ url, locals }) => loadGl('kasin', url, locals);

export const actions: Actions = glActions('kasin');
