import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { failField } from '$lib/server/form-errors';
import {
	createUser,
	deleteUser,
	DEFAULT_RESET_PASSWORD,
	getUsers,
	resetPassword,
	type UserInput
} from '$lib/server/services/users';
import { listModules } from '$lib/server/services/modules';
import { getAllDivisions, getDivisionOptions } from '$lib/server/services/divisions';
import { parseTableParams } from '$lib/server/services/paginate';
import { validatePasswordStrength } from '$lib/server/password';
import type { EntityStatus } from '$lib/types';

export const load: PageServerLoad = async ({ url }) => {
	const [result, modules, divisions, divisionOptions] = await Promise.all([
		getUsers(parseTableParams(url)),
		listModules(),
		getAllDivisions(),
		getDivisionOptions()
	]);
	return { result, modules, divisions, divisionOptions, defaultResetPassword: DEFAULT_RESET_PASSWORD };
};

export const actions: Actions = {
	create: async ({ request, locals }) => {
		const form = await request.formData();
		const username = String(form.get('username') ?? '').trim();
		const password = String(form.get('password') ?? '');
		if (!username) return failField('username', 'Username wajib diisi.');
		if (!password) return failField('password', 'Password wajib diisi untuk user baru.');
		const invalidPassword = validatePasswordStrength(password);
		if (invalidPassword) return failField('password', invalidPassword);

		const input: UserInput = {
			username,
			password,
			name: String(form.get('name') ?? '').trim(),
			avatarColor: randomColor(),
			status: String(form.get('status') ?? 'active') as EntityStatus,
			isAdmin: form.get('isAdmin') === 'true',
			seeAllSalesmen: form.get('seeAllSalesmen') === 'true',
			divisionId: String(form.get('divisionId') ?? '') || undefined
		};

		try {
			const user = await createUser(input, locals.user?.username);
			return { success: true, id: user.id };
		} catch (err) {
			if (isDuplicateKeyError(err)) {
				return failField('username', `Username "${username}" sudah dipakai.`, 409);
			}
			throw err;
		}
	},

	delete: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		if (id === locals.user?.id) {
			return fail(400, { error: 'Anda tidak dapat menghapus akun Anda sendiri.' });
		}
		const deleted = await deleteUser(id);
		if (!deleted) return fail(404, { error: 'User tidak ditemukan.' });
		return { success: true };
	},

	resetPassword: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const ok = await resetPassword(id);
		if (!ok) return fail(404, { error: 'User tidak ditemukan.' });
		return { success: true };
	}
};

function randomColor(): string {
	const colors = ['#6366f1', '#0ea5e9', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0d9488'];
	return colors[Math.floor(Math.random() * colors.length)];
}

/** SQL Server unique-constraint (2627) / unique-index (2601) violation, surfaced by `mssql` as RequestError. */
function isDuplicateKeyError(err: unknown): boolean {
	const number = (err as { number?: number })?.number;
	if (number === 2627 || number === 2601) return true;
	const message = err instanceof Error ? err.message : String(err);
	return /UNIQUE KEY|duplicate key/i.test(message);
}
