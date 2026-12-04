import { bayarActions, loadBayar } from '$lib/server/bayar-route';
import type { Actions, PageServerLoad } from './$types';

/** AP05 Pembayaran Hutang Dagang & Uang Muka Pembelian — see $lib/server/bayar-route. */
export const load: PageServerLoad = ({ url, locals }) => loadBayar('ap', url, locals);

export const actions: Actions = bayarActions('ap');
