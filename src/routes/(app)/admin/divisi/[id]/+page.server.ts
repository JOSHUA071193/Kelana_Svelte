import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { failField } from '$lib/server/form-errors';
import {
	getDivisionById,
	getDivisionMenuMatrix,
	setAllDivisionMenusForModule,
	setDivisionMenuActive,
	updateDivision
} from '$lib/server/services/divisions';
import type { EntityStatus } from '$lib/types';

/**
 * A Divisi's default menu access: the Sub Modul a new user of this Divisi starts with
 * (see `createUser`). Changing it never touches existing users — they pick it up only through
 * "Terapkan akses default divisi" on their own page, or the prompt after moving them here.
 */
export const load: PageServerLoad = async ({ params }) => {
	const division = await getDivisionById(params.id);
	if (!division) throw error(404, 'Divisi tidak ditemukan.');
	return { division, matrix: await getDivisionMenuMatrix(division.id) };
};

export const actions: Actions = {
	// "Edit Divisi" on this page — same dialog the list's Add uses, scoped to the Divisi in the URL.
	update: async ({ request, locals, params }) => {
		const form = await request.formData();
		const input = {
			name: String(form.get('name') ?? '').trim(),
			status: String(form.get('status') ?? 'active') as EntityStatus
		};
		if (!input.name) return failField('name', 'Nama divisi wajib diisi.');
		const updated = await updateDivision(params.id, input, locals.user?.username);
		if (!updated) return fail(404, { error: 'Divisi tidak ditemukan.' });
		return { success: true };
	},

	toggleMenu: async ({ request, locals, params }) => {
		const form = await request.formData();
		const menuKey = String(form.get('menuKey') ?? '');
		const isActive = String(form.get('isActive') ?? 'false') === 'true';

		const ok = await setDivisionMenuActive(params.id, menuKey, isActive, locals.user?.username);
		if (!ok) return fail(400, { error: 'Gagal mengubah akses default divisi.' });
		return { success: true };
	},

	toggleAllMenus: async ({ request, locals, params }) => {
		const form = await request.formData();
		const moduleKey = String(form.get('moduleKey') ?? '');
		const isActive = String(form.get('isActive') ?? 'false') === 'true';

		const ok = await setAllDivisionMenusForModule(params.id, moduleKey, isActive, locals.user?.username);
		if (!ok) return fail(400, { error: 'Gagal mengubah akses default divisi.' });
		return { success: true };
	}
};
