import { loadStokOpname, stokOpnameActions } from '$lib/server/stok-opname-route';
import type { Actions, PageServerLoad } from './$types';

/** Entry Fisik Stok Opname (Inventory242) — see $lib/server/stok-opname-route. */
export const load: PageServerLoad = ({ url, locals }) => loadStokOpname('entry', url, locals);

export const actions: Actions = stokOpnameActions('entry');
