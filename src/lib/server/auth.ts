import type { Cookies } from '@sveltejs/kit';
import type { SessionUser } from '$lib/types';
import { hashPassword, needsRehash, verifyPassword } from '$lib/server/password';
import {
	findUserById,
	findUserByUsername,
	getUserPermissions,
	markLoginFailed,
	markLoginSuccess,
	updatePasswordHash
} from '$lib/server/repositories/users';
import { getDivisionName } from '$lib/server/repositories/divisions';
import {
	createSession,
	deleteSession,
	deleteSessionsForUser,
	getSessionUserId
} from '$lib/server/repositories/sessions';
import { recordLogin } from '$lib/server/repositories/login-history';
import { notifyForceLogout } from '$lib/server/chat-hub';
import { describeUserAgent } from '$lib/user-agent';

export const SESSION_COOKIE = 'kelana_session';

export interface LoginResult {
	success: boolean;
	error?: string;
	sessionId?: string;
}

/**
 * Deliberately the same message for "no such user" and "wrong password" — telling them apart
 * would let anyone enumerate valid usernames.
 */
const INVALID_CREDENTIALS = 'Username atau password salah.';

export async function login(
	username: string,
	password: string,
	remember = false,
	meta: { ip?: string | null; userAgent?: string | null } = {}
): Promise<LoginResult> {
	const user = await findUserByUsername(username);
	if (!user || !user.passwordHash) {
		return { success: false, error: INVALID_CREDENTIALS };
	}

	const ok = await verifyPassword(password, user.passwordHash);
	if (!ok) {
		await markLoginFailed(user.id);
		return { success: false, error: INVALID_CREDENTIALS };
	}

	if (user.status !== 'active') {
		return { success: false, error: 'Akun Anda tidak aktif. Hubungi Administrator.' };
	}

	// Now that the password is known-good, quietly upgrade a hash stored with weaker
	// parameters. Failing here must not block a valid login, so it is best-effort.
	if (needsRehash(user.passwordHash)) {
		try {
			await updatePasswordHash(user.id, await hashPassword(password));
		} catch (err) {
			console.error('[auth] gagal memperbarui hash password:', err);
		}
	}

	await markLoginSuccess(user.id);

	// One user, one device: logging in anywhere else ends every other session this user had,
	// rather than letting them pile up across devices. Whoever held the old session finds out
	// immediately if they still have a tab open — with exactly which device just logged in,
	// while that's still fresh — and can check the login history afterwards either way, since
	// the session row itself won't survive to tell that story once this same login deletes it.
	const ip = meta.ip ?? null;
	const device = describeUserAgent(meta.userAgent);
	await deleteSessionsForUser(user.id);
	notifyForceLogout(user.id, { device, ip });
	const sessionId = await createSession(user.id, remember);
	await recordLogin(user.id, ip, meta.userAgent ?? null);
	return { success: true, sessionId };
}

export async function logout(sessionId: string | undefined): Promise<void> {
	if (sessionId) await deleteSession(sessionId);
}

/**
 * Resolves the session cookie to the user shown across the app. Runs on every request via
 * `hooks.server.ts`, so it is kept to three small indexed reads: session → user → permissions
 * (the Modul/Sub Modul catalog those permissions join against is cached separately).
 *
 * Status is re-checked on each request, so deactivating a user takes effect immediately
 * rather than at their next login.
 */
export async function getSessionUser(sessionId: string | undefined): Promise<SessionUser | null> {
	if (!sessionId) return null;

	const userId = await getSessionUserId(sessionId);
	if (!userId) return null;

	const user = await findUserById(userId);
	if (!user || user.status !== 'active') return null;

	const { moduleKeys } = await getUserPermissions(user.id);

	return {
		id: user.id,
		username: user.username,
		name: user.name,
		moduleKeys,
		avatarColor: user.avatarColor,
		avatarUrl: user.avatarUrl,
		isAdmin: user.isAdmin,
		divisionName: await getDivisionName(user.divisionId)
	};
}

/**
 * SvelteKit marks every cookie `Secure` by default unless the host is literally `localhost`,
 * and browsers silently drop a `Secure` cookie that arrives over plain HTTP. That is invisible
 * in local dev but breaks login entirely on any non-localhost HTTP deployment, so the flag is
 * tied to the actual protocol instead: plain HTTP hosts get a working cookie, and it upgrades
 * to `Secure` on its own once the app is served over HTTPS.
 */
function isSecureRequest(url: URL) {
	return url.protocol === 'https:';
}

/**
 * `remember` = true persists the cookie for 30 days; otherwise it's a
 * session cookie (no `maxAge`) that expires when the browser closes.
 */
export function setSessionCookie(cookies: Cookies, url: URL, sessionId: string, remember = false) {
	cookies.set(SESSION_COOKIE, sessionId, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: isSecureRequest(url),
		...(remember ? { maxAge: 60 * 60 * 24 * 30 } : {})
	});
}

export function clearSessionCookie(cookies: Cookies, url: URL) {
	cookies.delete(SESSION_COOKIE, { path: '/', secure: isSecureRequest(url) });
}
