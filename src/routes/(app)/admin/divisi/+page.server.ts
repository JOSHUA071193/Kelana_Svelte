import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { failField } from '$lib/server/form-errors';
import {
	createDivision,
	deleteDivision,
	getDivisions,
	type DivisionInput
} from '$lib/server/services/divisions';
import { parseTableParams } from '$lib/server/services/paginate';
import type { EntityStatus } from '$lib/types';

export const load: PageServerLoad = async ({ url }) => {
	return { result: await getDivisions(parseTableParams(url)) };
};

function parseInput(form: FormData): DivisionInput {
	return {
		name: String(form.get('name') ?? '').trim(),
		status: String(form.get('status') ?? 'active') as EntityStatus
	};
}

export const actions: Actions = {
	create: async ({ request, locals }) => {
		const form = await request.formData();
		const input = parseInput(form);
		if (!input.name) return failField('name', 'Nama divisi wajib diisi.');
		await createDivision(input, locals.user?.username);
		return { success: true };
	},

	// Editing lives on the Divisi's own page (`[id]`), like a user's in Manajemen User.
	delete: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const deleted = await deleteDivision(id);
		if (!deleted) return fail(404, { error: 'Divisi tidak ditemukan.' });
		return { success: true };
	}
};
