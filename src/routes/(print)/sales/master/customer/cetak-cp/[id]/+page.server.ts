import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getCustomerCpPrint } from '$lib/server/repositories/customers';
import type { PageServerLoad } from './$types';

/**
 * Print of a customer's Kontak Person (mCustomerSales3 "Print" → rpt_sales_CustCP.mrt). Outside the
 * app layout so it prints on its own; the path stays under /sales/master/customer so the same menu
 * permission covers it.
 */
export const load: PageServerLoad = async ({ params, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const cp = await getCustomerCpPrint(memberId, params.id);
	if (!cp) error(404, 'Customer tidak ditemukan.');
	return { cp };
};
