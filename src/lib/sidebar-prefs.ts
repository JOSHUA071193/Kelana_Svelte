/**
 * Sidebar layout preferences (collapsed, and the dragged width), kept in cookies rather than
 * localStorage so the server can render the sidebar at its real size.
 *
 * With localStorage the server always rendered the default 16rem, and the stored width was
 * applied only after hydration — through the width transition, so on every refresh the sidebar
 * visibly shrank and then grew back (and a collapsed one opened and closed again). A cookie
 * arrives with the request, so the first paint is already right and nothing changes after.
 *
 * Still per browser, not per account: this is about the screen in front of you.
 */

export const SIDEBAR_COLLAPSED_COOKIE = 'kelana-sidebar-collapsed';
export const SIDEBAR_WIDTH_COOKIE = 'kelana-sidebar-width';

/** Where these used to live. Read once to carry an existing choice over, then removed. */
export const LEGACY_COLLAPSED_KEY = 'kelana-sidebar-collapsed';
export const LEGACY_WIDTH_KEY = 'kelana-sidebar-width';

export const SIDEBAR_MIN_WIDTH = 200;
export const SIDEBAR_MAX_WIDTH = 480;

export interface SidebarPrefs {
	/** `null` when no cookie is set yet — lets the client tell "never chosen" from "chose open". */
	collapsed: boolean | null;
	/** `null` means never resized: the rem-based default applies. */
	width: number | null;
}

export function parseSidebarPrefs(read: (name: string) => string | undefined): SidebarPrefs {
	const rawCollapsed = read(SIDEBAR_COLLAPSED_COOKIE);
	const collapsed = rawCollapsed === '1' ? true : rawCollapsed === '0' ? false : null;
	return { collapsed, width: parseSidebarWidth(read(SIDEBAR_WIDTH_COOKIE)) };
}

export function parseSidebarWidth(raw: string | null | undefined): number | null {
	const value = Math.round(Number(raw));
	if (!raw || !Number.isFinite(value)) return null;
	return Math.min(Math.max(value, SIDEBAR_MIN_WIDTH), SIDEBAR_MAX_WIDTH);
}

/** Client-side only. `null` deletes the cookie. */
export function writeSidebarCookie(name: string, value: string | null) {
	if (typeof document === 'undefined') return;
	document.cookie =
		value === null
			? `${name}=; Path=/; Max-Age=0; SameSite=Lax`
			: `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
