import { loadStokOpname, stokOpnameActions } from '$lib/server/stok-opname-route';
import type { Actions, PageServerLoad } from './$types';

/** Generate Form Stok Opname (Inventory241) — see $lib/server/stok-opname-route. */
export const load: PageServerLoad = ({ url, locals }) => loadStokOpname('generate', url, locals);

export const actions: Actions = stokOpnameActions('generate');
