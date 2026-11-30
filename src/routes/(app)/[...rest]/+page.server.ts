import { error } from '@sveltejs/kit';
import catalog from '$lib/config/menu-catalog.json';
import type { PageServerLoad } from './$types';

/**
 * Placeholder for every menu in the catalog whose page has not been migrated from Code On Time
 * yet. A real route (e.g. src/routes/(app)/sales/so) always wins over this catch-all, so building
 * a page is all it takes to replace its placeholder. Anything not in the catalog is a plain 404.
 */
export const load: PageServerLoad = ({ url }) => {
	for (const mod of catalog.modules) {
		const sub = mod.sub.find((s) => s.path === url.pathname);
		if (sub) return { title: sub.nama, moduleName: mod.nama, cot: sub.cot };
	}
	error(404, 'Halaman tidak ditemukan.');
};
