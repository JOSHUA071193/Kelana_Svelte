import type { ModuleKey, PaginatedResult, PaginationParams, User } from '$lib/types';
import type { DbUser } from '$lib/server/repositories/users';
import {
	listUsers,
	listUsersWithModules,
	findUserById,
	getUserPermissions,
	getMenuFlags,
	insertUser,
	updateUserRow,
	deleteUserRow,
	resetUserPassword,
	setMenuActive,
	setModuleMenus,
	applyDivisionMenus
} from '$lib/server/repositories/users';
import { buildMenuMatrix } from './menu-matrix';
import { listDivisions } from '$lib/server/repositories/divisions';
import { defaultSort, distinctValues, paginate } from './paginate';
import type { DistinctResult } from '$lib/table-filter';

/**
 * User accounts + per-user Sub Modul access, backed by `dbo.App_User` / `dbo.App_UserMenu`
 * via `$lib/server/repositories/users`. This service maps the repository's `DbUser` onto the
 * app's `User` shape and keeps the paginate/search behaviour the admin grid relies on.
 */

function toUser(u: DbUser & { moduleKeys?: ModuleKey[] }): User {
	return {
		id: u.id,
		username: u.username,
		name: u.name,
		moduleKeys: u.moduleKeys ?? [],
		avatarColor: u.avatarColor,
		avatarUrl: u.avatarUrl,
		status: u.status,
		isAdmin: u.isAdmin,
		seeAllSalesmen: u.seeAllSalesmen,
		divisionId: u.divisionId
	};
}

const searchFields = (u: User) => [u.name, u.username];

export async function getUsers(params: PaginationParams): Promise<PaginatedResult<User>> {
	const [users, divisions] = await Promise.all([listUsersWithModules(), listDivisions()]);
	const divisionNames = new Map(divisions.map((d) => [d.id, d.name]));

	return paginate(users.map(toUser), params, {
		searchFields,
		// The Divisi column holds an id but shows a name, so it sorts by the name — by id it
		// would come out in whatever order the divisions happened to be created. No division
		// reads as empty and leads, like any other empty cell.
		sort: (rows, sortBy, sortDir) => {
			if (sortBy !== 'divisionId') return defaultSort(rows, sortBy, sortDir);
			const nameOf = (u: User) => (u.divisionId ? (divisionNames.get(u.divisionId) ?? '') : '');
			const sorted = [...rows].sort((a, b) =>
				nameOf(a).localeCompare(nameOf(b), 'id', { numeric: true, sensitivity: 'base' })
			);
			return sortDir === 'desc' ? sorted.reverse() : sorted;
		}
	});
}

/** Checklist values for the grid's one free-text column (the rest have fixed option lists). */
export async function getUserDistinct(
	params: PaginationParams,
	column: string,
	q: string
): Promise<DistinctResult> {
	if (column !== 'name') return { options: [], total: 0, truncated: false };
	return distinctValues((await listUsersWithModules()).map(toUser), params, column, q, searchFields);
}

export async function getAllUsers(): Promise<User[]> {
	return (await listUsers()).map(toUser);
}

export async function getUserById(id: string): Promise<User | undefined> {
	const user = await findUserById(id);
	if (!user) return undefined;
	const { moduleKeys } = await getUserPermissions(id);
	return toUser({ ...user, moduleKeys });
}

export type UserInput = {
	username: string;
	password: string;
	name: string;
	avatarColor: string;
	status: User['status'];
	isAdmin: boolean;
	seeAllSalesmen: boolean;
	divisionId?: string;
};

/**
 * A new account starts with its Divisi's menu template (Master Divisi → Akses Menu), so the
 * admin only has to adjust the exceptions afterwards. No Divisi, no menus.
 */
export async function createUser(input: UserInput, actor = 'system'): Promise<User> {
	const created = await insertUser(input, actor);
	if (input.divisionId) await applyDivisionMenus(created.id, input.divisionId, actor);
	const { moduleKeys } = await getUserPermissions(created.id);
	return toUser({ ...created, moduleKeys });
}

/**
 * "Terapkan template divisi": replaces this user's access with their current Divisi's
 * template. Returns the number of Sub Modul now on, or `null` when the user has no Divisi.
 */
export async function applyUserDivisionTemplate(userId: string, actor = 'system'): Promise<number | null> {
	const user = await findUserById(userId);
	if (!user?.divisionId) return null;
	return applyDivisionMenus(userId, user.divisionId, actor);
}

export type UserPatchInput = {
	name: string;
	status: User['status'];
	isAdmin: boolean;
	seeAllSalesmen: boolean;
	divisionId?: string;
	password?: string;
};

export async function updateUser(
	id: string,
	input: UserPatchInput,
	actor = 'system'
): Promise<User | undefined> {
	const updated = await updateUserRow(id, input, actor);
	return updated ? toUser(updated) : undefined;
}

export async function deleteUser(id: string): Promise<boolean> {
	return deleteUserRow(id);
}

/** Password a user's account is reset to from the Manajemen User screen. */
export const DEFAULT_RESET_PASSWORD = 'user123%';

export async function resetPassword(id: string): Promise<boolean> {
	return resetUserPassword(id, DEFAULT_RESET_PASSWORD);
}

/** Modul & Sub Modul access tree for the Manajemen User detail screen. */
export async function getUserMenuMatrix(userId: string) {
	return buildMenuMatrix(await getMenuFlags(userId));
}

export async function setUserMenuActive(
	userId: string,
	menuKey: string,
	isActive: boolean,
	actor = 'system'
): Promise<boolean> {
	await setMenuActive(userId, menuKey, isActive, actor);
	return true;
}

/** Module checkbox = bulk toggle: flip every Sub Modul of one Modul for this user. */
export async function setUserModuleEnabled(
	userId: string,
	moduleKey: ModuleKey,
	isActive: boolean,
	actor = 'system'
): Promise<boolean> {
	await setModuleMenus(userId, moduleKey, isActive, actor);
	return true;
}

/** "Pilih Semua" for one Modul — same effect as the module checkbox. */
export async function setAllMenusForModule(
	userId: string,
	moduleKey: ModuleKey,
	isActive: boolean,
	actor = 'system'
): Promise<boolean> {
	await setModuleMenus(userId, moduleKey, isActive, actor);
	return true;
}
