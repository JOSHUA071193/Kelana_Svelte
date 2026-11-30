import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { SESSION_COOKIE, clearSessionCookie, logout } from '$lib/server/auth';

export const POST: RequestHandler = async ({ cookies, url }) => {
	await logout(cookies.get(SESSION_COOKIE));
	clearSessionCookie(cookies, url);
	throw redirect(303, '/login');
};
