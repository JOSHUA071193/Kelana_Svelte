import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { failField } from '$lib/server/form-errors';
import {
	createModule,
	deleteModule,
	getModuleOptions,
	listModules,
	reorderModules,
	updateModule
} from '$lib/server/services/modules';
import {
	createMenuItem,
	deleteMenuItem,
	getAllMenuItems,
	reorderMenuItems,
	updateMenuItem
} from '$lib/server/services/menu-items';
import type { EntityStatus, MenuGroupLevel } from '$lib/types';

export const load: PageServerLoad = async () => {
	const [modules, moduleOptions, allMenuItems] = await Promise.all([
		listModules(),
		getModuleOptions(),
		getAllMenuItems()
	]);
	return { modules, moduleOptions, allMenuItems };
};

export const actions: Actions = {
	createModule: async ({ request }) => {
		const form = await request.formData();
		const label = String(form.get('label') ?? '').trim();
		if (!label) return failField('label', 'Nama modul wajib diisi.');

		const result = await createModule({
			label,
			icon: String(form.get('icon') ?? 'boxes'),
			status: String(form.get('status') ?? 'active') as EntityStatus
		});
		if (!result.ok) return fail(400, { error: result.error });
		return { success: true };
	},

	updateModule: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const label = String(form.get('label') ?? '').trim();
		if (!id) return fail(400, { error: 'Modul tidak valid.' });
		if (!label) return failField('label', 'Nama modul wajib diisi.');

		const result = await updateModule(id, {
			label,
			icon: String(form.get('icon') ?? 'boxes'),
			status: String(form.get('status') ?? 'active') as EntityStatus
		});
		if (!result.ok) return fail(400, { error: result.error });
		return { success: true };
	},

	deleteModule: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const result = await deleteModule(id);
		if (!result.ok) return fail(400, { error: result.error });
		return { success: true };
	},

	reorderModules: async ({ request }) => {
		const form = await request.formData();
		const orderedIds = JSON.parse(String(form.get('orderedIds') ?? '[]')) as string[];
		const ok = await reorderModules(orderedIds);
		if (!ok) return fail(400, { error: 'Gagal menyimpan urutan modul.' });
		return { success: true };
	},

	createMenuItem: async ({ request }) => {
		const form = await request.formData();
		const label = String(form.get('label') ?? '').trim();
		const moduleKey = String(form.get('moduleKey') ?? '');
		if (!moduleKey) return failField('moduleKey', 'Modul wajib dipilih.');
		if (!label) return failField('label', 'Nama sub modul wajib diisi.');

		const result = await createMenuItem(
			{
				moduleKey,
				label,
				level: Number(form.get('level') ?? 0) as MenuGroupLevel,
				status: String(form.get('status') ?? 'active') as EntityStatus
			},
			Number(form.get('position') ?? 1)
		);
		if (!result.ok) return fail(400, { error: result.error });
		return { success: true };
	},

	updateMenuItem: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const label = String(form.get('label') ?? '').trim();
		const moduleKey = String(form.get('moduleKey') ?? '');
		if (!id) return fail(400, { error: 'Sub modul tidak valid.' });
		if (!moduleKey) return failField('moduleKey', 'Modul wajib dipilih.');
		if (!label) return failField('label', 'Nama sub modul wajib diisi.');

		const result = await updateMenuItem(
			id,
			{
				moduleKey,
				label,
				level: Number(form.get('level') ?? 0) as MenuGroupLevel,
				status: String(form.get('status') ?? 'active') as EntityStatus,
				path: String(form.get('path') ?? '').trim() || undefined
			},
			Number(form.get('position') ?? 1)
		);
		if (!result.ok) return fail(400, { error: result.error });
		return { success: true };
	},

	deleteMenuItem: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const result = await deleteMenuItem(id);
		if (!result.ok) return fail(400, { error: result.error });
		return { success: true };
	},

	reorderMenuItems: async ({ request }) => {
		const form = await request.formData();
		const moduleKey = String(form.get('moduleKey') ?? '');
		const orderedIds = JSON.parse(String(form.get('orderedIds') ?? '[]')) as string[];
		const ok = await reorderMenuItems(moduleKey, orderedIds);
		if (!ok) return fail(400, { error: 'Gagal menyimpan urutan sub modul.' });
		return { success: true };
	}
};
