import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { listUmbPo, listUmbSuppliers } from '$lib/server/repositories/uang-muka-pembelian';
import type { RequestHandler } from './$types';

/**
 * The form's lookup windows:
 *   ?kind=supplier          the member's suppliers (ddw_mSupplier)
 *   ?kind=po&supplier=      the supplier's open Purchase Orders (dropdown_PurchaseOrder_UangMuka)
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const kind = url.searchParams.get('kind');
	if (kind === 'supplier') return json(await listUmbSuppliers(memberId));
	if (kind === 'po') return json(await listUmbPo(memberId, url.searchParams.get('supplier') ?? ''));
	error(400, 'Lookup tidak dikenal.');
};
