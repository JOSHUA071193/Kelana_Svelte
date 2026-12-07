import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getRetur, listReturCustomers, listReturProduk, listReturSo } from '$lib/server/repositories/retur';
import type { RequestHandler } from './$types';

/**
 * The form's lookup windows:
 *   ?kind=customer            the member's active customers (dropdown_Customer)
 *   ?kind=so&customer=        the customer's finished sales orders (dropdown_salesorder_4retur)
 *   ?kind=produk&sj=          products for a draft retur (ddw_mProduk_by_Divisi)
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const kind = url.searchParams.get('kind');
	if (kind === 'customer') return json(await listReturCustomers(memberId));
	if (kind === 'so') return json(await listReturSo(memberId, url.searchParams.get('customer') ?? ''));
	if (kind === 'produk') {
		const sjId = Number(url.searchParams.get('sj'));
		if (!Number.isSafeInteger(sjId) || sjId <= 0 || !(await getRetur(memberId, 'retur', sjId))) error(400, 'Retur tidak valid.');
		return json(await listReturProduk(memberId, sjId));
	}
	error(400, 'Lookup tidak dikenal.');
};
