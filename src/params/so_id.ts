import type { ParamMatcher } from '@sveltejs/kit';

/** An order id in a detail route (`/sales/so/online/<id>`, `/b2b/<id>`) — digits only, so `distinct` and `export` stay the list's own endpoints. */
export const match = ((param: string): boolean => /^\d{1,15}$/.test(param)) satisfies ParamMatcher;
