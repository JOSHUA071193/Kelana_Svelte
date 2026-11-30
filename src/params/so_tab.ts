import type { ParamMatcher } from '@sveltejs/kit';

/** The Sales Order list's tabs — anything else under /sales/so is an SO id. */
export const match = ((param: string): param is 'online' | 'offline' | 'b2b' | 'history' =>
	param === 'online' || param === 'offline' || param === 'b2b' || param === 'history') satisfies ParamMatcher;
