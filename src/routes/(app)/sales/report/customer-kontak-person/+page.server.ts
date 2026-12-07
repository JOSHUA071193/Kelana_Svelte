import { error } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { listKontakPerson, listKontakPersonSalesman } from '$lib/server/repositories/report-kontak-person';
import type { PageServerLoad } from './$types';

/** Report › Sales › Customer Kontak Person; `?salesman=` picks one salesman (none = all). */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const salesmen = await listKontakPersonSalesman(memberId);
	const asked = url.searchParams.get('salesman') ?? '';
	const salesman = salesmen.some((x) => x.id === asked) ? asked : '';
	const [member, result] = await Promise.all([getMemberInfo(memberId), listKontakPerson(memberId, salesman, parseTableParams(url, '', 10))]);
	return { memberId, member, salesmen, salesman, result };
};
