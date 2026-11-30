import type { ModuleKey, SessionUser } from '$lib/types';
import { getMenuItems } from '$lib/server/repositories/menu';
import { getUserPermissions } from '$lib/server/repositories/users';

type PermissionUser = Pick<SessionUser, 'id' | 'moduleKeys' | 'isAdmin'>;

/** Paths gated by the `isAdmin` flag rather than the Modul/Sub Modul catalog — Administrator isn't a real Modul. */
const ADMIN_ONLY_PREFIXES = ['/admin'];

/**
 * Which Sub Modul this user may see. Permission lives on a single axis (`App_UserMenu`);
 * a Modul counts as visible when at least one of its Sub Modul is allowed, which is what
 * `getUserPermissions` derives.
 *
 * Computed server-side so a user can never reach a menu just by knowing its URL.
 * Returns plain string keys, not full records — the sidebar joins these against the
 * Modul/Sub Modul catalog (sent separately through load data) to build the render tree.
 */
export async function getVisibleMenuKeysForUser(
	user: PermissionUser
): Promise<{ moduleKeys: ModuleKey[]; menuKeys: string[] }> {
	return getUserPermissions(user.id);
}

export async function isMenuAllowedForUser(user: PermissionUser, menuKey: string): Promise<boolean> {
	const { menuKeys } = await getUserPermissions(user.id);
	return menuKeys.includes(menuKey);
}

/**
 * API routes that belong to a menu page but don't sit under its path. Without this they match
 * no menu and are refused to everyone. Checked as the page they serve instead.
 */
const PATH_ALIASES: [prefix: string, servesPath: string][] = [
	['/api/customer', '/master/customer'],
	['/api/lookup/customer-parent', '/master/customer'],
	['/api/lookup/kodepos', '/master/customer'],
	['/api/lookup/produk', '/master/customer']
];

/**
 * Pages and endpoints that belong to no menu and are open to every signed-in user. Anything
 * else must match a menu the user holds — a path no menu covers is refused rather than let
 * through, so a page whose menu was never created (or was lost, e.g. by restoring the database
 * from live) is closed instead of open to everyone.
 */
const OPEN_PREFIXES = ['/dashboard', '/profile', '/chat', '/api/chat', '/api/theme', '/avatar', '/logout'];

const underPrefix = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + '/');

export async function isPathAllowedForUser(user: PermissionUser, path: string): Promise<boolean> {
	if (ADMIN_ONLY_PREFIXES.some((prefix) => underPrefix(path, prefix))) {
		return user.isAdmin === true;
	}

	const alias = PATH_ALIASES.find(([prefix]) => underPrefix(path, prefix));
	if (alias) path = alias[1];

	// Every menu, inactive ones included: a switched-off Sub Modul still owns its path, and
	// `getUserPermissions` grants only active ones — so switching a menu off closes its page.
	// Longest path wins, so a nested menu isn't claimed by a shorter one above it.
	const menu = (await getMenuItems())
		.filter((m) => m.path && underPrefix(path, m.path))
		.sort((a, b) => b.path.length - a.path.length)[0];
	if (!menu) return OPEN_PREFIXES.some((prefix) => underPrefix(path, prefix));

	return isMenuAllowedForUser(user, menu.key);
}
