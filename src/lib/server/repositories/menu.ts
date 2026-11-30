import { query, queryWith } from '$lib/server/db';
import type { MenuGroupLevel, ModuleKey } from '$lib/types';
import type { EntityStatus } from '$lib/types/common';
import type { MenuItemRecord, ModuleRecord } from '$lib/types/catalog';

/**
 * Reads the Modul / Sub Modul catalog from `dbo.App_Modul` and `dbo.App_SubModul`.
 *
 * The catalog is tiny (a handful of Modul, tens of Sub Modul) but is needed on *every*
 * request — the route guard and the sidebar both consult it — so it is cached in process
 * memory for a short TTL rather than re-queried each time. Admin edits call
 * `invalidateMenuCache()` so changes appear immediately instead of after the TTL.
 *
 * The database uses integer PKs while the app models menus by string key. The numeric id
 * *is* the key: `String(ModulID)` / `String(SubModulID)`. That keeps `ModuleKey = string`
 * in `$lib/types/auth` unchanged, so the sidebar, tab bar and breadcrumb need no changes.
 * Routing still uses the `Path` column.
 */

const CACHE_TTL_MS = 30_000;

interface Catalog {
	modules: ModuleRecord[];
	menuItems: MenuItemRecord[];
}

let cache: Catalog | null = null;
let cachedAt = 0;
let inflight: Promise<Catalog> | null = null;

interface ModulRow {
	ModulID: number;
	Nama: string | null;
	Icon: string | null;
	Urutan: number | null;
	IsAktif: boolean | null;
}

interface SubModulRow {
	SubModulID: number;
	ModulID: number;
	Nama: string | null;
	Path: string | null;
	GroupLevel: number | null;
	Urutan: number | null;
	IsAktif: boolean | null;
}

/** `GroupLevel` is a smallint in SQL; clamp it to the 0..3 the UI knows how to render. */
function toLevel(value: number | null): MenuGroupLevel {
	return value === 1 || value === 2 || value === 3 ? value : 0;
}

async function loadCatalog(): Promise<Catalog> {
	const [modulRows, subModulRows] = await Promise.all([
		query<ModulRow>(
			`SELECT ModulID, Nama, Icon, Urutan, IsAktif FROM dbo.App_Modul ORDER BY Urutan, ModulID`
		),
		query<SubModulRow>(
			`SELECT SubModulID, ModulID, Nama, Path, GroupLevel, Urutan, IsAktif
			 FROM dbo.App_SubModul ORDER BY ModulID, Urutan, SubModulID`
		)
	]);

	return {
		modules: modulRows.map((r) => ({
			id: String(r.ModulID),
			key: String(r.ModulID),
			label: r.Nama ?? '',
			icon: r.Icon ?? '',
			order: r.Urutan ?? 0,
			status: r.IsAktif ? 'active' : 'inactive'
		})),
		menuItems: subModulRows.map((r) => ({
			id: String(r.SubModulID),
			key: String(r.SubModulID),
			moduleKey: String(r.ModulID),
			label: r.Nama ?? '',
			path: r.Path ?? '',
			level: toLevel(r.GroupLevel),
			order: r.Urutan ?? 0,
			status: r.IsAktif ? 'active' : 'inactive'
		}))
	};
}

export async function getCatalog(): Promise<Catalog> {
	if (cache && Date.now() - cachedAt < CACHE_TTL_MS) return cache;
	// Collapse concurrent misses into one query instead of a thundering herd on cache expiry.
	if (inflight) return inflight;

	inflight = loadCatalog()
		.then((result) => {
			cache = result;
			cachedAt = Date.now();
			return result;
		})
		.finally(() => {
			inflight = null;
		});

	return inflight;
}

/** Call after any write to App_Modul / App_SubModul so the next read sees it. */
export function invalidateMenuCache(): void {
	cache = null;
	cachedAt = 0;
}

export async function getModules(): Promise<ModuleRecord[]> {
	return (await getCatalog()).modules;
}

export async function getMenuItems(): Promise<MenuItemRecord[]> {
	return (await getCatalog()).menuItems;
}

/** Active-only, which is what the sidebar and the route guard care about. */
export async function getActiveMenuItems(): Promise<MenuItemRecord[]> {
	return (await getCatalog()).menuItems.filter((m) => m.status === 'active');
}

export async function getModuleKeyOf(menuKey: string): Promise<ModuleKey | undefined> {
	return (await getCatalog()).menuItems.find((m) => m.key === menuKey)?.moduleKey;
}

// --- Writes -------------------------------------------------------------------
//
// Every write ends with `invalidateMenuCache()` so the sidebar and route guard see the
// change on the very next request instead of after the cache TTL. `ModulID` / `SubModulID`
// are IDENTITY columns, so inserts read the new id back via `OUTPUT INSERTED`.

export interface ModuleWrite {
	label: string;
	icon: string;
	status: EntityStatus;
}

export interface SubModulWrite {
	moduleKey: string;
	label: string;
	level: MenuGroupLevel;
	status: EntityStatus;
	/**
	 * Edit only: a hand-set `Path`, for when a page's route lives somewhere other than the
	 * auto-generated one (e.g. a Master Data page under `/master/*`). Omitted = keep the path.
	 */
	path?: string;
}

/** True when another Sub Modul already uses `path`. */
export async function subModulPathTaken(path: string, exceptId: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(
		`SELECT COUNT(*) AS n FROM dbo.App_SubModul WHERE Path = @path AND SubModulID <> @id`,
		{ path, id: Number(exceptId) }
	);
	return Number(rows[0]?.n ?? 0) > 0;
}

/** "Sales Order (SO)" -> "sales-order-so". */
function slugify(label: string): string {
	return label
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

/** Auto path for a new/edited Sub Modul: `/<modul-slug>/<label-slug>`, report levels under `/report/`. */
function buildPath(moduleSlug: string, label: string, level: MenuGroupLevel): string {
	const slug = slugify(label) || 'menu';
	return level === 3 ? `/${moduleSlug}/report/${slug}` : `/${moduleSlug}/${slug}`;
}

function mapModule(r: ModulRow): ModuleRecord {
	return {
		id: String(r.ModulID),
		key: String(r.ModulID),
		label: r.Nama ?? '',
		icon: r.Icon ?? '',
		order: r.Urutan ?? 0,
		status: r.IsAktif ? 'active' : 'inactive'
	};
}

function mapSubModul(r: SubModulRow): MenuItemRecord {
	return {
		id: String(r.SubModulID),
		key: String(r.SubModulID),
		moduleKey: String(r.ModulID),
		label: r.Nama ?? '',
		path: r.Path ?? '',
		level: toLevel(r.GroupLevel),
		order: r.Urutan ?? 0,
		status: r.IsAktif ? 'active' : 'inactive'
	};
}

async function moduleSlugOf(modulId: number): Promise<string> {
	const rows = await queryWith<{ Nama: string | null }>(
		`SELECT Nama FROM dbo.App_Modul WHERE ModulID = @id`,
		{ id: modulId }
	);
	return slugify(rows[0]?.Nama ?? '') || String(modulId);
}

/** Rewrites Urutan = 10, 20, 30... for one Modul's Sub Modul, optionally moving `moveId` to `position` (1-based). */
async function reindexSubModuls(modulId: number, moveId?: number, position?: number): Promise<void> {
	const rows = await queryWith<{ SubModulID: number }>(
		`SELECT SubModulID FROM dbo.App_SubModul WHERE ModulID = @id ORDER BY Urutan, SubModulID`,
		{ id: modulId }
	);
	let ids = rows.map((r) => r.SubModulID);
	if (moveId !== undefined) {
		ids = ids.filter((x) => x !== moveId);
		const at = Math.min(Math.max((position ?? ids.length + 1) - 1, 0), ids.length);
		ids.splice(at, 0, moveId);
	}
	for (let i = 0; i < ids.length; i++) {
		await queryWith(`UPDATE dbo.App_SubModul SET Urutan = @u WHERE SubModulID = @sid`, {
			u: (i + 1) * 10,
			sid: ids[i]
		});
	}
}

export async function insertModule(input: ModuleWrite): Promise<ModuleRecord> {
	const rows = await queryWith<ModulRow>(
		`INSERT INTO dbo.App_Modul (Nama, Icon, Urutan, IsAktif)
		 OUTPUT INSERTED.ModulID, INSERTED.Nama, INSERTED.Icon, INSERTED.Urutan, INSERTED.IsAktif
		 SELECT @nama, @icon, ISNULL(MAX(Urutan), 0) + 10, @aktif FROM dbo.App_Modul`,
		{ nama: input.label, icon: input.icon, aktif: input.status === 'active' }
	);
	invalidateMenuCache();
	return mapModule(rows[0]);
}

export async function updateModuleRow(id: string, input: ModuleWrite): Promise<ModuleRecord | undefined> {
	const modulId = Number(id);
	if (!Number.isInteger(modulId)) return undefined;
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.App_Modul SET Nama = @nama, Icon = @icon, IsAktif = @aktif WHERE ModulID = @id;
		 SELECT @@ROWCOUNT AS affected;`,
		{ id: modulId, nama: input.label, icon: input.icon, aktif: input.status === 'active' }
	);
	invalidateMenuCache();
	if ((rows[0]?.affected ?? 0) === 0) return undefined;
	const back = await queryWith<ModulRow>(
		`SELECT ModulID, Nama, Icon, Urutan, IsAktif FROM dbo.App_Modul WHERE ModulID = @id`,
		{ id: modulId }
	);
	return back[0] ? mapModule(back[0]) : undefined;
}

/** Deleting a Modul cascades: its Sub Modul and every per-user permission row for them go too. */
export async function deleteModuleRow(id: string): Promise<boolean> {
	const modulId = Number(id);
	if (!Number.isInteger(modulId)) return false;
	const rows = await queryWith<{ affected: number }>(
		`BEGIN TRY
		   BEGIN TRAN;
		   DELETE FROM dbo.App_UserMenu
		    WHERE SubModulID IN (SELECT SubModulID FROM dbo.App_SubModul WHERE ModulID = @id);
		   DELETE FROM dbo.App_SubModul WHERE ModulID = @id;
		   DELETE FROM dbo.App_Modul WHERE ModulID = @id;
		   SELECT @@ROWCOUNT AS affected;
		   COMMIT;
		 END TRY
		 BEGIN CATCH
		   IF @@TRANCOUNT > 0 ROLLBACK;
		   THROW;
		 END CATCH;`,
		{ id: modulId }
	);
	invalidateMenuCache();
	return (rows[0]?.affected ?? 0) > 0;
}

export async function reorderModuleRows(orderedIds: string[]): Promise<void> {
	for (let i = 0; i < orderedIds.length; i++) {
		const modulId = Number(orderedIds[i]);
		if (!Number.isInteger(modulId)) continue;
		await queryWith(`UPDATE dbo.App_Modul SET Urutan = @u WHERE ModulID = @id`, {
			u: (i + 1) * 10,
			id: modulId
		});
	}
	invalidateMenuCache();
}

export async function insertSubModul(input: SubModulWrite, position: number): Promise<MenuItemRecord> {
	const modulId = Number(input.moduleKey);
	const path = buildPath(await moduleSlugOf(modulId), input.label, input.level);
	// Urutan is a smallint; 30000 just parks the new row at the end until reindexSubModuls
	// renumbers the whole Modul to 10, 20, 30... immediately below.
	const rows = await queryWith<{ SubModulID: number }>(
		`INSERT INTO dbo.App_SubModul (ModulID, Nama, Path, GroupLevel, Urutan, IsAktif)
		 OUTPUT INSERTED.SubModulID
		 VALUES (@modulId, @nama, @path, @level, 30000, @aktif)`,
		{ modulId, nama: input.label, path, level: input.level, aktif: input.status === 'active' }
	);
	const newId = rows[0].SubModulID;
	await reindexSubModuls(modulId, newId, position);
	invalidateMenuCache();
	const back = await queryWith<SubModulRow>(
		`SELECT SubModulID, ModulID, Nama, Path, GroupLevel, Urutan, IsAktif
		 FROM dbo.App_SubModul WHERE SubModulID = @id`,
		{ id: newId }
	);
	return mapSubModul(back[0]);
}

export async function updateSubModulRow(
	id: string,
	input: SubModulWrite,
	position: number
): Promise<MenuItemRecord | undefined> {
	const subId = Number(id);
	if (!Number.isInteger(subId)) return undefined;

	const current = await queryWith<{ ModulID: number }>(
		`SELECT ModulID FROM dbo.App_SubModul WHERE SubModulID = @id`,
		{ id: subId }
	);
	if (!current[0]) return undefined;
	const oldModulId = current[0].ModulID;
	const newModulId = Number(input.moduleKey);

	// `Path` is never regenerated: it is only built once, on create. A page's route lives in the
	// code at that path, so renaming or moving the menu must not send the link somewhere the
	// page isn't — and paths set by hand (the seeded `/master/*` ones) must survive an edit.
	// It changes only when the admin types a new one in (`input.path`), to follow a page that
	// was moved in the code.
	await queryWith(
		`UPDATE dbo.App_SubModul
		 SET ModulID = @modulId, Nama = @nama, GroupLevel = @level, IsAktif = @aktif,
		     Path = ISNULL(@path, Path)
		 WHERE SubModulID = @id`,
		{
			id: subId,
			modulId: newModulId,
			nama: input.label,
			level: input.level,
			aktif: input.status === 'active',
			path: input.path || null
		}
	);

	if (oldModulId !== newModulId) await reindexSubModuls(oldModulId);
	await reindexSubModuls(newModulId, subId, position);
	invalidateMenuCache();

	const back = await queryWith<SubModulRow>(
		`SELECT SubModulID, ModulID, Nama, Path, GroupLevel, Urutan, IsAktif
		 FROM dbo.App_SubModul WHERE SubModulID = @id`,
		{ id: subId }
	);
	return back[0] ? mapSubModul(back[0]) : undefined;
}

export async function deleteSubModulRow(id: string): Promise<boolean> {
	const subId = Number(id);
	if (!Number.isInteger(subId)) return false;

	const current = await queryWith<{ ModulID: number }>(
		`SELECT ModulID FROM dbo.App_SubModul WHERE SubModulID = @id`,
		{ id: subId }
	);
	if (!current[0]) return false;

	await queryWith(
		`BEGIN TRY
		   BEGIN TRAN;
		   DELETE FROM dbo.App_UserMenu WHERE SubModulID = @id;
		   DELETE FROM dbo.App_SubModul WHERE SubModulID = @id;
		   COMMIT;
		 END TRY
		 BEGIN CATCH
		   IF @@TRANCOUNT > 0 ROLLBACK;
		   THROW;
		 END CATCH;`,
		{ id: subId }
	);
	await reindexSubModuls(current[0].ModulID);
	invalidateMenuCache();
	return true;
}

export async function reorderSubModulRows(moduleKey: string, orderedIds: string[]): Promise<void> {
	for (let i = 0; i < orderedIds.length; i++) {
		const subId = Number(orderedIds[i]);
		if (!Number.isInteger(subId)) continue;
		await queryWith(
			`UPDATE dbo.App_SubModul SET Urutan = @u WHERE SubModulID = @sid AND ModulID = @modulId`,
			{ u: (i + 1) * 10, sid: subId, modulId: Number(moduleKey) }
		);
	}
	invalidateMenuCache();
}
