import { glActions, loadGl } from '$lib/server/gl-jurnal-route';
import type { Actions, PageServerLoad } from './$types';

/** GL01 Jurnal Memorial — see $lib/server/gl-jurnal-route. */
export const load: PageServerLoad = ({ url, locals }) => loadGl('memorial', url, locals);

export const actions: Actions = glActions('memorial');
