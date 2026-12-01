import { redirect, type Handle } from '@sveltejs/kit';
import { SESSION_COOKIE, getSessionUser } from '$lib/server/auth';
import { isPathAllowedForUser } from '$lib/server/permissions';
import { getThemePrefs } from '$lib/server/repositories/users';
import { FONT_OPTIONS, RADIUS_OPTIONS, SCALE_OPTIONS } from '$lib/config/theme';

const PUBLIC_PATHS = ['/login'];

/** Pages that moved: old path prefix → new, so bookmarks still land (query kept). */
const MOVED: [string, string][] = [
	['/sales/report/monitoring-pengiriman', '/sales/report/monitoring-fg'],
	['/sales/generate-so', '/sales/so/generate'],
	['/sales/monitoring-so', '/sales/so/monitoring']
];

/**
 * Preference name → the `<html>` attribute it drives. Values equal to the default are left
 * out entirely: every palette/accent/sidebar CSS block is keyed on the attribute being
 * present, so "absent" *is* the default, and writing it would only make the server and the
 * client disagree about how the same state looks in the DOM.
 */
const ATTR_DEFAULTS = {
	color: ['data-theme', 'default'],
	palette: ['data-palette', 'neutral'],
	sidebar: ['data-sidebar', 'default']
} as const;

function escapeAttr(value: string): string {
	return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/**
 * Builds the attributes that put the user's theme on screen at first paint.
 *
 * Without this the page is painted from localStorage (see the inline script in app.html),
 * which is per-browser: a second device has nothing stored, paints the defaults, and only
 * switches once hydration applies what the account had saved — a visible flash.
 *
 * `data-mode` is passed along rather than resolved here on purpose. 'system' depends on the
 * OS setting, which only the browser can see, so the inline script still decides the
 * light/dark class — this just tells it what the account chose so it doesn't have to guess
 * from empty storage.
 */
function themeAttributes(prefs: Record<string, string>): string {
	const attrs: string[] = ['data-ssr-theme'];
	if (prefs.mode) attrs.push(`data-mode="${escapeAttr(prefs.mode)}"`);

	for (const [key, [attr, fallback]] of Object.entries(ATTR_DEFAULTS)) {
		const value = prefs[key];
		if (value && value !== fallback) attrs.push(`${attr}="${escapeAttr(value)}"`);
	}

	const style: string[] = [];
	const radius = RADIUS_OPTIONS.find((r) => r.value === prefs.radius);
	if (radius) style.push(`--radius:${radius.size}`);
	const scale = SCALE_OPTIONS.find((s) => s.value === prefs.scale);
	if (scale) style.push(`font-size:${scale.size}`);
	const font = FONT_OPTIONS.find((f) => f.value === prefs.font);
	if (font) style.push(`--font-sans:${font.family}`);
	if (style.length > 0) attrs.push(`style="${escapeAttr(style.join(';'))}"`);

	return attrs.join(' ');
}

/**
 * The stylesheet for a Google font, so it starts downloading with the page instead of after
 * hydration. Carries the id `applyFont()` looks for, so the client adopts this tag rather
 * than appending a second one.
 */
function fontLink(prefs: Record<string, string>): string {
	const font = FONT_OPTIONS.find((f) => f.value === prefs.font);
	if (!font || !('google' in font) || !font.google) return '';
	const href = `https://fonts.googleapis.com/css2?family=${font.google}&display=swap`;
	return `<link id="kelana-google-font" rel="stylesheet" href="${escapeAttr(href)}">`;
}

export const handle: Handle = async ({ event, resolve }) => {
	const sessionId = event.cookies.get(SESSION_COOKIE);
	const user = await getSessionUser(sessionId);
	event.locals.user = user;
	event.locals.themePrefs = null;

	const { pathname } = event.url;
	const isPublic = PUBLIC_PATHS.some((p) => p === pathname);

	const moved = MOVED.find(([from]) => pathname === from || pathname.startsWith(`${from}/`));
	if (moved) throw redirect(301, moved[1] + pathname.slice(moved[0].length) + event.url.search);

	if (!user && !isPublic) {
		// A cookie that didn't resolve to anyone means this session was ended from elsewhere
		// (another device logging in, a password change, deactivation) rather than this
		// visitor simply never having logged in — worth a word so it doesn't read as a bug.
		const params = new URLSearchParams();
		if (pathname !== '/') params.set('redirectTo', pathname);
		if (sessionId) params.set('notice', 'session-ended');
		const query = params.toString();
		throw redirect(303, query ? `/login?${query}` : '/login');
	}

	if (user && pathname === '/login') {
		throw redirect(303, '/dashboard');
	}

	if (user && !isPublic && pathname !== '/' && pathname !== '/dashboard') {
		if (!(await isPathAllowedForUser(user, pathname))) {
			// A script calling an API gets a plain refusal, not a redirect to an HTML page.
			if (pathname.startsWith('/api/')) {
				return new Response(JSON.stringify({ error: 'Tidak punya akses.' }), {
					status: 403,
					headers: { 'content-type': 'application/json' }
				});
			}
			throw redirect(303, '/dashboard');
		}
	}

	// Only for the request that returns a page. Client-side navigations re-run `load` but
	// reuse the `<html>` already on screen, so fetching preferences for them would be a
	// query per navigation to fill an attribute nobody reads again.
	const isDocument =
		!event.isDataRequest && (event.request.headers.get('accept')?.includes('text/html') ?? false);
	if (user && isDocument) {
		event.locals.themePrefs = await getThemePrefs(user.id);
	}

	const prefs = event.locals.themePrefs;
	if (!prefs) return resolve(event);

	const attributes = themeAttributes(prefs);
	const link = fontLink(prefs);
	return resolve(event, {
		transformPageChunk: ({ html }) =>
			html
				.replace('<html lang="en"', `<html lang="en" ${attributes}`)
				.replace('</head>', `${link}</head>`)
	});
};
