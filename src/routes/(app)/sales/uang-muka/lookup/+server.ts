import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { listReturCustomers } from '$lib/server/repositories/retur';
import { listUmSo } from '$lib/server/repositories/uang-muka';
import type { RequestHandler } from './$types';

/**
 * The form's lookup windows:
 *   ?kind=customer          the member's active customers (dropdown_Customer)
 *   ?kind=so&customer=      the customer's open KONTRAK sales orders (dropdown_SalesOrder_UangMuka)
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const kind = url.searchParams.get('kind');
	if (kind === 'customer') return json(await listReturCustomers(memberId));
	if (kind === 'so') return json(await listUmSo(memberId, url.searchParams.get('customer') ?? ''));
	error(400, 'Lookup tidak dikenal.');
};
