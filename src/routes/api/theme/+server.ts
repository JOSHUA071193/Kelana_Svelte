import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { saveThemePrefs } from '$lib/server/repositories/users';
import {
	FONT_OPTIONS,
	RADIUS_OPTIONS,
	SCALE_OPTIONS,
	SIDEBAR_STYLES,
	THEME_COLORS,
	THEME_MODES,
	THEME_PALETTES
} from '$lib/config/theme';

/**
 * Every field is checked against its own option list rather than stored as sent. These
 * values come back out as `data-*` attributes on `<html>`, and the list is the same one
 * the picker offers, so anything outside it is a client that has been tampered with —
 * drop the field instead of persisting it.
 */
const ALLOWED: Record<string, ReadonlySet<string>> = {
	mode: new Set(THEME_MODES),
	color: new Set(THEME_COLORS.map((c) => c.value)),
	font: new Set(FONT_OPTIONS.map((f) => f.value)),
	palette: new Set(THEME_PALETTES.map((p) => p.value)),
	sidebar: new Set(SIDEBAR_STYLES.map((s) => s.value)),
	radius: new Set(RADIUS_OPTIONS.map((r) => r.value)),
	scale: new Set(SCALE_OPTIONS.map((s) => s.value))
};

/** Stores the caller's own appearance preferences so they follow the account to another device. */
export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user;
	if (!user) return json({ error: 'Tidak ada sesi.' }, { status: 401 });

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) return json({ error: 'Body tidak valid.' }, { status: 400 });

	const prefs: Record<string, string> = {};
	for (const [key, allowed] of Object.entries(ALLOWED)) {
		const value = body[key];
		if (typeof value === 'string' && allowed.has(value)) prefs[key] = value;
	}
	if (Object.keys(prefs).length === 0) {
		return json({ error: 'Tidak ada preferensi yang dikenali.' }, { status: 400 });
	}

	await saveThemePrefs(user.id, prefs);
	return json({ ok: true });
};
