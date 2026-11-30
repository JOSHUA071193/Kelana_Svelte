import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { login, setSessionCookie } from '$lib/server/auth';

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.user) {
		throw redirect(303, '/dashboard');
	}
	return {};
};

export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		const form = await request.formData();
		const username = String(form.get('username') ?? '').trim();
		const password = String(form.get('password') ?? '');

		if (!username || !password) {
			return fail(400, {
				error: 'Username dan password wajib diisi.',
				username,
				field: username ? 'password' : 'username'
			});
		}

		const remember = form.get('remember') === 'true';

		const result = await login(username, password, remember, {
			ip: getClientAddress(),
			userAgent: request.headers.get('user-agent')
		});
		if (!result.success || !result.sessionId) {
			return fail(401, { error: result.error ?? 'Login gagal.', username, field: 'password' });
		}

		setSessionCookie(cookies, url, result.sessionId, remember);

		const redirectTo = url.searchParams.get('redirectTo');
		throw redirect(303, redirectTo && redirectTo.startsWith('/') ? redirectTo : '/dashboard');
	}
};
