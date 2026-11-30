import { queryWith } from '$lib/server/db';
import type { EntityStatus } from '$lib/types/common';
import type { ModuleKey } from '$lib/types';
import { hashPassword } from '$lib/server/password';

/**
 * User accounts and menu permissions, backed by `dbo.App_User` and `dbo.App_UserMenu`.
 *
 * Permission model is a single axis: `App_UserMenu` says which Sub Modul a user may open.
 * A Modul counts as "active for this user" when at least one of its Sub Modul is active —
 * there is no separate user↔Modul table. In the UI the Modul checkbox is a bulk toggle over
 * its Sub Modul rows (see `setModuleMenus`).
 *
 * Rows in `App_UserMenu` are created lazily: a Sub Modul with no row is simply not allowed.
 * Toggling upserts via MERGE against the unique index `IX_App_UserMenu (UserID, SubModulID)`,
 * so newly added Sub Modul need no backfill and two admins editing at once cannot collide.
 */

export interface DbUser {
	id: string;
	username: string;
	name: string;
	passwordHash: string | null;
	avatarColor: string;
	avatarUrl?: string;
	status: 'active' | 'inactive';
	isAdmin: boolean;
	/** Sees every salesman in the sales reports, like an admin (the old MKT_SU role). */
	seeAllSalesmen: boolean;
	divisionId?: string;
	lastLogin: Date | null;
}

interface UserRow {
	UserID: number;
	UserName: string;
	Nama: string | null;
	PasswordHash: string | null;
	AvatarColor: string | null;
	AvatarBytes: number | null;
	Updated: Date | null;
	DivisiID: string | number | null;
	IsAdmin: boolean | null;
	LihatSemuaSalesman: boolean | null;
	IsAktif: boolean | null;
	LastLogin: Date | null;
}

/**
 * `AvatarUrl` holds a whole `data:image/...;base64,...` blob and is deliberately NOT
 * selected here: it rides along in the session user, which the app layout ships with
 * EVERY page load and client-side navigation — one 2 MB photo turned every response
 * into a multi-megabyte payload. What comes back instead is just enough to build a
 * cacheable URL to `/avatar/<id>` (see `getAvatarDataUrl` and that route).
 */
const USER_COLUMNS = `UserID, UserName, Nama, PasswordHash, AvatarColor,
                      DATALENGTH(AvatarUrl) AS AvatarBytes, Updated,
                      DivisiID, IsAdmin, LihatSemuaSalesman, IsAktif, LastLogin`;

function mapUser(row: UserRow): DbUser {
	return {
		id: String(row.UserID),
		username: row.UserName,
		name: row.Nama ?? row.UserName,
		passwordHash: row.PasswordHash,
		avatarColor: row.AvatarColor ?? '#6366f1',
		// Versioned by size + last-update so the browser caches it hard but still picks
		// up a new photo the moment the profile is saved.
		avatarUrl: row.AvatarBytes
			? `/avatar/${row.UserID}?v=${row.AvatarBytes}-${row.Updated ? new Date(row.Updated).getTime() : 0}`
			: undefined,
		status: row.IsAktif ? 'active' : 'inactive',
		isAdmin: row.IsAdmin === true,
		seeAllSalesmen: row.LihatSemuaSalesman === true,
		// DivisiID is a bigint; the mssql driver hands those back as strings once they
		// exceed the safe-integer range, so normalise to string either way.
		divisionId: row.DivisiID === null ? undefined : String(row.DivisiID),
		lastLogin: row.LastLogin
	};
}

export async function findUserByUsername(username: string): Promise<DbUser | undefined> {
	const rows = await queryWith<UserRow>(
		`SELECT ${USER_COLUMNS} FROM dbo.App_User WHERE UserName = @username`,
		{ username }
	);
	return rows[0] ? mapUser(rows[0]) : undefined;
}

export async function findUserById(id: string): Promise<DbUser | undefined> {
	const userId = Number(id);
	if (!Number.isInteger(userId)) return undefined;

	const rows = await queryWith<UserRow>(
		`SELECT ${USER_COLUMNS} FROM dbo.App_User WHERE UserID = @userId`,
		{ userId }
	);
	return rows[0] ? mapUser(rows[0]) : undefined;
}

export async function markLoginSuccess(userId: string): Promise<void> {
	await queryWith(`UPDATE dbo.App_User SET LastLogin = GETDATE() WHERE UserID = @userId`, {
		userId: Number(userId)
	});
}

export async function markLoginFailed(userId: string): Promise<void> {
	await queryWith(`UPDATE dbo.App_User SET LastLoginFailed = GETDATE() WHERE UserID = @userId`, {
		userId: Number(userId)
	});
}

/** The raw `data:` URL of a user's photo — only the `/avatar/<id>` route needs this. */
export async function getAvatarDataUrl(userId: string): Promise<string | null> {
	const id = Number(userId);
	if (!Number.isInteger(id)) return null;
	const rows = await queryWith<{ AvatarUrl: string | null }>(
		`SELECT AvatarUrl FROM dbo.App_User WHERE UserID = @id`,
		{ id }
	);
	return rows[0]?.AvatarUrl || null;
}

/**
 * The subset of a profile a user may edit about themselves (see /profile).
 *
 * `avatar` is three-state on purpose: the page no longer holds the photo's bytes (it
 * only gets the `/avatar/<id>` URL), so "left alone" has to be distinguishable from
 * "replaced" and "removed" — otherwise an ordinary name change would overwrite the
 * stored image with the text of its own URL.
 */
export async function updateOwnProfile(
	userId: string,
	input: { name: string; avatar: { action: 'keep' } | { action: 'clear' } | { action: 'set'; dataUrl: string } },
	actor: string
): Promise<boolean> {
	const id = Number(userId);
	if (!Number.isInteger(id)) return false;

	const keep = input.avatar.action === 'keep';
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.App_User
		 SET Nama = @name,
		     AvatarUrl = CASE WHEN @keepAvatar = 1 THEN AvatarUrl ELSE @avatarUrl END,
		     UserUpdate = @actor, Updated = GETDATE()
		 WHERE UserID = @id;
		 SELECT @@ROWCOUNT AS affected;`,
		{
			id,
			name: input.name,
			keepAvatar: keep,
			avatarUrl: input.avatar.action === 'set' ? input.avatar.dataUrl : null,
			actor
		}
	);
	return (rows[0]?.affected ?? 0) > 0;
}

/** Rewrites a stored hash in place — used when `needsRehash()` says the parameters are stale. */
export async function updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
	await queryWith(
		`UPDATE dbo.App_User SET PasswordHash = @passwordHash WHERE UserID = @userId`,
		{ userId: Number(userId), passwordHash }
	);
}

// --- Appearance preferences ----------------------------------------------

/**
 * Theme preferences travel as one JSON string (see `ThemePrefs` in schema-app-tables.sql
 * for why). Anything unparseable is treated as "not set" rather than thrown: a corrupt
 * preference blob must never be able to keep someone out of the app.
 */
export async function getThemePrefs(userId: string): Promise<Record<string, string> | null> {
	const rows = await queryWith<{ ThemePrefs: string | null }>(
		`SELECT ThemePrefs FROM dbo.App_User WHERE UserID = @userId`,
		{ userId: Number(userId) }
	);
	const raw = rows[0]?.ThemePrefs;
	if (!raw) return null;
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : null;
	} catch {
		return null;
	}
}

export async function saveThemePrefs(userId: string, prefs: Record<string, string>): Promise<void> {
	await queryWith(`UPDATE dbo.App_User SET ThemePrefs = @prefs WHERE UserID = @userId`, {
		userId: Number(userId),
		prefs: JSON.stringify(prefs)
	});
}

// --- Permissions ---------------------------------------------------------

export interface UserPermissions {
	/** Sub Modul keys (stringified SubModulID) this user may open. */
	menuKeys: string[];
	/** Modul keys (stringified ModulID) derived from those Sub Modul. */
	moduleKeys: ModuleKey[];
}

/**
 * Everything the sidebar and route guard need, in one round trip.
 * Inactive Modul/Sub Modul are excluded here so a deactivated menu can't be reached by URL
 * even if its permission row is still active.
 *
 * An admin holds every active Sub Modul regardless of `App_UserMenu` — their rows are kept
 * (not read) so they come back into force if the admin flag is ever removed.
 */
export async function getUserPermissions(userId: string): Promise<UserPermissions> {
	const id = Number(userId);
	if (!Number.isInteger(id)) return { menuKeys: [], moduleKeys: [] };

	const rows = await queryWith<{ SubModulID: number; ModulID: number }>(
		`SELECT sm.SubModulID, sm.ModulID
		 FROM dbo.App_SubModul sm
		 JOIN dbo.App_Modul m ON m.ModulID = sm.ModulID
		 WHERE sm.IsAktif = 1 AND m.IsAktif = 1
		   AND (EXISTS (SELECT 1 FROM dbo.App_User u WHERE u.UserID = @id AND u.IsAdmin = 1)
		        OR EXISTS (SELECT 1 FROM dbo.App_UserMenu um
		                   WHERE um.UserID = @id AND um.SubModulID = sm.SubModulID AND um.IsAktif = 1))`,
		{ id }
	);

	return {
		menuKeys: rows.map((r) => String(r.SubModulID)),
		moduleKeys: [...new Set(rows.map((r) => String(r.ModulID)))]
	};
}

/** Toggles one Sub Modul for one user, inserting the row if it doesn't exist yet. */
export async function setMenuActive(
	userId: string,
	menuKey: string,
	isActive: boolean,
	actor: string
): Promise<void> {
	const id = Number(userId);
	const subModulId = Number(menuKey);
	if (!Number.isInteger(id) || !Number.isInteger(subModulId)) return;

	await queryWith(
		`MERGE dbo.App_UserMenu AS target
		 USING (SELECT @id AS UserID, @subModulId AS SubModulID) AS src
		    ON target.UserID = src.UserID AND target.SubModulID = src.SubModulID
		 WHEN MATCHED THEN
		    UPDATE SET IsAktif = @isActive, UserUpdate = @actor, Updated = GETDATE()
		 WHEN NOT MATCHED THEN
		    INSERT (UserID, SubModulID, IsAktif, UserCreate, Created)
		    VALUES (src.UserID, src.SubModulID, @isActive, @actor, GETDATE());`,
		{ id, subModulId, isActive, actor }
	);
}

/**
 * Bulk toggle for a whole Modul — this is what the Modul checkbox does. Because module
 * membership is derived, switching a Modul off means switching every one of its Sub Modul off.
 */
export async function setModuleMenus(
	userId: string,
	moduleKey: string,
	isActive: boolean,
	actor: string
): Promise<void> {
	const id = Number(userId);
	const modulId = Number(moduleKey);
	if (!Number.isInteger(id) || !Number.isInteger(modulId)) return;

	await queryWith(
		`MERGE dbo.App_UserMenu AS target
		 USING (SELECT @id AS UserID, SubModulID FROM dbo.App_SubModul
		        WHERE ModulID = @modulId AND IsAktif = 1) AS src
		    ON target.UserID = src.UserID AND target.SubModulID = src.SubModulID
		 WHEN MATCHED THEN
		    UPDATE SET IsAktif = @isActive, UserUpdate = @actor, Updated = GETDATE()
		 WHEN NOT MATCHED THEN
		    INSERT (UserID, SubModulID, IsAktif, UserCreate, Created)
		    VALUES (src.UserID, src.SubModulID, @isActive, @actor, GETDATE());`,
		{ id, modulId, isActive, actor }
	);
}

/**
 * Makes a user's access exactly their Divisi's template (`App_DivisiMenu`): every Sub Modul in
 * it on, every other one off. Used on a new account and by "Terapkan template divisi". Rows are
 * switched off rather than deleted, like a manual untick. Returns how many end up on.
 */
export async function applyDivisionMenus(userId: string, divisionId: string, actor: string): Promise<number> {
	const id = Number(userId);
	if (!Number.isInteger(id) || !divisionId) return 0;

	const rows = await queryWith<{ active: number }>(
		`MERGE dbo.App_UserMenu AS target
		 USING (SELECT sm.SubModulID,
		               CAST(CASE WHEN dm.SubModulID IS NULL THEN 0 ELSE 1 END AS bit) AS IsAktif
		        FROM dbo.App_SubModul sm
		        LEFT JOIN dbo.App_DivisiMenu dm
		               ON dm.SubModulID = sm.SubModulID AND dm.DivisiID = @divisionId) AS src
		    ON target.UserID = @id AND target.SubModulID = src.SubModulID
		 WHEN MATCHED AND target.IsAktif <> src.IsAktif THEN
		    UPDATE SET IsAktif = src.IsAktif, UserUpdate = @actor, Updated = GETDATE()
		 WHEN NOT MATCHED AND src.IsAktif = 1 THEN
		    INSERT (UserID, SubModulID, IsAktif, UserCreate, Created)
		    VALUES (@id, src.SubModulID, 1, @actor, GETDATE());
		 SELECT COUNT(*) AS active FROM dbo.App_UserMenu WHERE UserID = @id AND IsAktif = 1;`,
		{ id, divisionId, actor }
	);
	return rows[0]?.active ?? 0;
}

/** Raw permission rows for one user, for building the admin toggle matrix. */
export async function getMenuFlags(userId: string): Promise<Map<string, boolean>> {
	const id = Number(userId);
	if (!Number.isInteger(id)) return new Map();

	const rows = await queryWith<{ SubModulID: number; IsAktif: boolean | null }>(
		`SELECT SubModulID, IsAktif FROM dbo.App_UserMenu WHERE UserID = @id`,
		{ id }
	);
	return new Map(rows.map((r) => [String(r.SubModulID), r.IsAktif === true]));
}

// --- Account CRUD ------------------------------------------------------------

/** Every account, newest first — the admin list and the chat contact list both read this. */
export async function listUsers(): Promise<DbUser[]> {
	const rows = await queryWith<UserRow>(
		`SELECT ${USER_COLUMNS} FROM dbo.App_User ORDER BY UserID DESC`,
		{}
	);
	return rows.map(mapUser);
}

/** Same list, each row carrying its derived Modul keys — for the Manajemen User grid's "Modul" column.
 * Admins get every active Modul, matching `getUserPermissions`. */
export async function listUsersWithModules(): Promise<(DbUser & { moduleKeys: ModuleKey[] })[]> {
	const users = await listUsers();
	const rows = await queryWith<{ UserID: number; ModulID: number }>(
		`SELECT DISTINCT um.UserID, sm.ModulID
		 FROM dbo.App_UserMenu um
		 JOIN dbo.App_SubModul sm ON sm.SubModulID = um.SubModulID
		 JOIN dbo.App_Modul m     ON m.ModulID     = sm.ModulID
		 WHERE um.IsAktif = 1 AND sm.IsAktif = 1 AND m.IsAktif = 1
		 UNION
		 SELECT u.UserID, sm.ModulID
		 FROM dbo.App_User u
		 CROSS JOIN dbo.App_SubModul sm
		 JOIN dbo.App_Modul m ON m.ModulID = sm.ModulID
		 WHERE u.IsAdmin = 1 AND sm.IsAktif = 1 AND m.IsAktif = 1`,
		{}
	);
	const byUser = new Map<string, ModuleKey[]>();
	for (const r of rows) {
		const key = String(r.UserID);
		const list = byUser.get(key) ?? [];
		list.push(String(r.ModulID));
		byUser.set(key, list);
	}
	return users.map((u) => ({ ...u, moduleKeys: byUser.get(u.id) ?? [] }));
}

export interface NewUser {
	username: string;
	/** Plain text — hashed here before it touches the database. */
	password: string;
	name: string;
	avatarColor: string;
	status: EntityStatus;
	isAdmin: boolean;
	seeAllSalesmen: boolean;
	divisionId?: string;
}

export async function insertUser(input: NewUser, actor: string): Promise<DbUser> {
	const rows = await queryWith<UserRow>(
		`INSERT INTO dbo.App_User
		     (UserName, Nama, PasswordHash, AvatarColor, DivisiID, IsAdmin, LihatSemuaSalesman, IsAktif, UserCreate, Created)
		 OUTPUT ${INSERTED_COLUMNS}
		 VALUES (@username, @name, @hash, @color, @divisionId, @isAdmin, @seeAll, @isAktif, @actor, GETDATE())`,
		{
			username: input.username,
			name: input.name,
			hash: await hashPassword(input.password),
			color: input.avatarColor,
			divisionId: input.divisionId ?? null,
			isAdmin: input.isAdmin,
			seeAll: input.seeAllSalesmen,
			isAktif: input.status === 'active',
			actor
		}
	);
	return mapUser(rows[0]);
}

export interface UserPatch {
	name: string;
	status: EntityStatus;
	isAdmin: boolean;
	seeAllSalesmen: boolean;
	divisionId?: string;
	/** When set, the password is changed too (plain text, hashed here). */
	password?: string;
}

export async function updateUserRow(
	id: string,
	patch: UserPatch,
	actor: string
): Promise<DbUser | undefined> {
	const userId = Number(id);
	if (!Number.isInteger(userId)) return undefined;

	const hash = patch.password ? await hashPassword(patch.password) : null;
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.App_User
		 SET Nama = @name,
		     IsAktif = @isAktif,
		     IsAdmin = @isAdmin,
		     LihatSemuaSalesman = @seeAll,
		     DivisiID = @divisionId,
		     PasswordHash = COALESCE(@hash, PasswordHash),
		     UserUpdate = @actor,
		     Updated = GETDATE()
		 WHERE UserID = @id;
		 SELECT @@ROWCOUNT AS affected;`,
		{
			id: userId,
			name: patch.name,
			isAktif: patch.status === 'active',
			isAdmin: patch.isAdmin,
			seeAll: patch.seeAllSalesmen,
			divisionId: patch.divisionId ?? null,
			hash,
			actor
		}
	);
	if ((rows[0]?.affected ?? 0) === 0) return undefined;
	return findUserById(id);
}

/** Removes the account along with its menu-permission rows and any live sessions. */
export async function deleteUserRow(id: string): Promise<boolean> {
	const userId = Number(id);
	if (!Number.isInteger(userId)) return false;

	const rows = await queryWith<{ affected: number }>(
		`BEGIN TRY
		   BEGIN TRAN;
		   DELETE FROM dbo.App_UserMenu WHERE UserID = @id;
		   DELETE FROM dbo.App_UserSession WHERE UserID = @id;
		   DELETE FROM dbo.App_User WHERE UserID = @id;
		   SELECT @@ROWCOUNT AS affected;
		   COMMIT;
		 END TRY
		 BEGIN CATCH
		   IF @@TRANCOUNT > 0 ROLLBACK;
		   THROW;
		 END CATCH;`,
		{ id: userId }
	);
	return (rows[0]?.affected ?? 0) > 0;
}

export async function resetUserPassword(id: string, plainPassword: string): Promise<boolean> {
	const userId = Number(id);
	if (!Number.isInteger(userId)) return false;
	await updatePasswordHash(id, await hashPassword(plainPassword));
	return true;
}

/**
 * The same shape as {@link USER_COLUMNS}, written out for an `OUTPUT` clause.
 *
 * It cannot be derived from that string by prefixing each comma-separated piece: once
 * `AvatarBytes` became the expression `DATALENGTH(AvatarUrl)`, prefixing produced
 * `INSERTED.DATALENGTH(AvatarUrl)` and every attempt to create a user failed. In OUTPUT the
 * table qualifier belongs on the column inside the call, not in front of it.
 */
const INSERTED_COLUMNS = `INSERTED.UserID, INSERTED.UserName, INSERTED.Nama,
                          INSERTED.PasswordHash, INSERTED.AvatarColor,
                          DATALENGTH(INSERTED.AvatarUrl) AS AvatarBytes, INSERTED.Updated,
                          INSERTED.DivisiID, INSERTED.IsAdmin, INSERTED.LihatSemuaSalesman, INSERTED.IsAktif,
                          INSERTED.LastLogin`;
