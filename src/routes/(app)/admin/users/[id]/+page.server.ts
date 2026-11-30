import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { failField } from '$lib/server/form-errors';
import {
	applyUserDivisionTemplate,
	getUserById,
	getUserMenuMatrix,
	setAllMenusForModule,
	setUserMenuActive,
	setUserModuleEnabled,
	updateUser
} from '$lib/server/services/users';
import { getDivisionOptions } from '$lib/server/services/divisions';
import { validatePasswordStrength } from '$lib/server/password';
import type { EntityStatus, ModuleKey } from '$lib/types';

export const load: PageServerLoad = async ({ params }) => {
	const user = await getUserById(params.id);
	if (!user) throw error(404, 'User tidak ditemukan.');

	const [matrix, divisionOptions] = await Promise.all([
		getUserMenuMatrix(user.id),
		getDivisionOptions()
	]);

	return { user, matrix, divisionOptions };
};

export const actions: Actions = {
	update: async ({ request, locals, params }) => {
		const form = await request.formData();
		const password = String(form.get('password') ?? '');
		const isAdmin = form.get('isAdmin') === 'true';

		if (params.id === locals.user?.id && locals.user.isAdmin && !isAdmin) {
			return failField('isAdmin', 'Anda tidak dapat menonaktifkan status Administrator untuk diri sendiri.');
		}

		const input: {
			name: string;
			status: EntityStatus;
			isAdmin: boolean;
			seeAllSalesmen: boolean;
			divisionId?: string;
			password?: string;
		} = {
			name: String(form.get('name') ?? '').trim(),
			status: String(form.get('status') ?? 'active') as EntityStatus,
			isAdmin,
			seeAllSalesmen: form.get('seeAllSalesmen') === 'true',
			divisionId: String(form.get('divisionId') ?? '') || undefined
		};
		if (password) {
			const invalidPassword = validatePasswordStrength(password);
			if (invalidPassword) return failField('password', invalidPassword);
			input.password = password;
		}

		const updated = await updateUser(params.id, input, locals.user?.username);
		if (!updated) return fail(404, { error: 'User tidak ditemukan.' });
		return { success: true };
	},

	toggleMenu: async ({ request, locals, params }) => {
		const form = await request.formData();
		const menuKey = String(form.get('menuKey') ?? '');
		const isActive = String(form.get('isActive') ?? 'false') === 'true';

		const ok = await setUserMenuActive(params.id, menuKey, isActive, locals.user?.username);
		if (!ok) return fail(400, { error: 'Gagal mengubah akses sub modul.' });
		return { success: true };
	},

	toggleModule: async ({ request, locals, params }) => {
		const form = await request.formData();
		const moduleKey = String(form.get('moduleKey') ?? '') as ModuleKey;
		const enabled = String(form.get('enabled') ?? 'false') === 'true';

		const ok = await setUserModuleEnabled(params.id, moduleKey, enabled, locals.user?.username);
		if (!ok) return fail(400, { error: 'Gagal mengubah akses modul.' });
		return { success: true };
	},

	toggleAllMenus: async ({ request, locals, params }) => {
		const form = await request.formData();
		const moduleKey = String(form.get('moduleKey') ?? '') as ModuleKey;
		const isActive = String(form.get('isActive') ?? 'false') === 'true';

		const ok = await setAllMenusForModule(params.id, moduleKey, isActive, locals.user?.username);
		if (!ok) return fail(400, { error: 'Gagal mengubah akses sub modul.' });
		return { success: true };
	},

	applyDivisionTemplate: async ({ locals, params }) => {
		const active = await applyUserDivisionTemplate(params.id, locals.user?.username);
		if (active === null) return fail(400, { error: 'User ini belum punya divisi.' });
		return { success: true, active };
	}
};
