import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { failField } from '$lib/server/form-errors';
import { clearSessionCookie } from '$lib/server/auth';
import { hashPassword, validatePasswordStrength, verifyPassword } from '$lib/server/password';
import { findUserById, updateOwnProfile, updatePasswordHash } from '$lib/server/repositories/users';
import { deleteSessionsForUser } from '$lib/server/repositories/sessions';
import { getLoginHistory } from '$lib/server/repositories/login-history';
import { describeUserAgent } from '$lib/user-agent';

export const load: PageServerLoad = async ({ locals }) => {
	const user = await findUserById(locals.user!.id);
	if (!user) throw error(404, 'User tidak ditemukan.');

	const history = await getLoginHistory(locals.user!.id);

	// Never ship the password hash to the browser.
	const { passwordHash: _passwordHash, ...safeUser } = user;
	return {
		user: safeUser,
		loginHistory: history.map((h) => ({
			loginAt: h.loginAt,
			ipAddress: h.ipAddress,
			device: describeUserAgent(h.userAgent)
		}))
	};
};

export const actions: Actions = {
	updateProfile: async ({ request, locals }) => {
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		if (!name) return failField('name', 'Nama wajib diisi.');

		// The page only holds the photo's URL, never its bytes, so it says explicitly
		// what it wants done: leave it, replace it, or drop it.
		const action = String(form.get('avatarAction') ?? 'keep');
		let avatar: Parameters<typeof updateOwnProfile>[1]['avatar'] = { action: 'keep' };
		if (action === 'clear') {
			avatar = { action: 'clear' };
		} else if (action === 'set') {
			const dataUrl = String(form.get('avatarData') ?? '').trim();
			if (!dataUrl.startsWith('data:image/')) {
				return fail(400, { error: 'Format foto tidak dikenali.' });
			}
			// The page downscales before sending; this is the backstop that keeps a
			// multi-megabyte photo from ever reaching the column again.
			if (dataUrl.length > 400_000) {
				return fail(400, { error: 'Foto terlalu besar. Coba gambar yang lebih kecil.' });
			}
			avatar = { action: 'set', dataUrl };
		}

		const ok = await updateOwnProfile(locals.user!.id, { name, avatar }, locals.user!.username);
		if (!ok) return fail(404, { error: 'User tidak ditemukan.' });
		return { success: true };
	},

	changePassword: async ({ request, locals, cookies, url }) => {
		const form = await request.formData();
		const currentPassword = String(form.get('currentPassword') ?? '');
		const newPassword = String(form.get('newPassword') ?? '');
		const confirmPassword = String(form.get('confirmPassword') ?? '');

		const user = await findUserById(locals.user!.id);
		if (!user?.passwordHash || !(await verifyPassword(currentPassword, user.passwordHash))) {
			return failField('currentPassword', 'Password saat ini salah.');
		}
		const invalid = validatePasswordStrength(newPassword);
		if (invalid) return failField('newPassword', invalid);
		if (newPassword !== confirmPassword) {
			return failField('confirmPassword', 'Konfirmasi password baru tidak cocok.');
		}

		await updatePasswordHash(user.id, await hashPassword(newPassword));

		// A password change should force a fresh login everywhere, including the browser
		// that just made the change — otherwise anyone who already had this tab open stays
		// signed in on the old session, which defeats the point of changing the password.
		await deleteSessionsForUser(user.id);
		clearSessionCookie(cookies, url);

		throw redirect(303, '/login?notice=password-changed');
	}
};
