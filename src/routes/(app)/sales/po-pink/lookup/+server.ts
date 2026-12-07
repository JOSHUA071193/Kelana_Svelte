import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { listReturCustomers } from '$lib/server/repositories/retur';
import { getPink, listPinkProduk } from '$lib/server/repositories/po-pink';
import type { RequestHandler } from './$types';

/**
 * The form's lookup windows:
 *   ?kind=customer     the member's active customers (ddw_mCustomer)
 *   ?kind=produk&pp=   products of a draft's principal with their G01 stock
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const kind = url.searchParams.get('kind');
	if (kind === 'customer') return json(await listReturCustomers(memberId));
	if (kind === 'produk') {
		const id = Number(url.searchParams.get('pp'));
		if (!Number.isSafeInteger(id) || id <= 0 || !(await getPink(memberId, 'po-pink', id))) error(400, 'PO Pink tidak valid.');
		return json(await listPinkProduk(memberId, id));
	}
	error(400, 'Lookup tidak dikenal.');
};
