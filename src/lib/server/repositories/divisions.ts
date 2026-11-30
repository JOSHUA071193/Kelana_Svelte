import { query, queryWith } from '$lib/server/db';
import type { Division } from '$lib/types';

/**
 * Divisi, stored in this app's own table `dbo.App_Divisi` (see scripts/schema-app-tables.sql).
 * The KELANA database has no legacy Divisi table to borrow (PNU used mTabelSetup), so the app
 * owns it outright.
 */

interface DivisiRow {
	DivisiID: number;
	Nama: string | null;
	IsAktif: boolean | null;
	Urutan: number | null;
}

const COLUMNS = 'DivisiID, Nama, IsAktif, Urutan';

function mapDivision(row: DivisiRow): Division {
	return {
		id: String(row.DivisiID),
		code: String(row.DivisiID),
		name: row.Nama ?? '',
		status: row.IsAktif ? 'active' : 'inactive',
		createdAt: ''
	};
}

export async function listDivisions(): Promise<Division[]> {
	const rows = await query<DivisiRow>(`SELECT ${COLUMNS} FROM dbo.App_Divisi ORDER BY Urutan, Nama`);
	return rows.map(mapDivision);
}

export async function findDivisionById(id: string | undefined): Promise<Division | undefined> {
	if (!id || !/^\d+$/.test(id)) return undefined;
	const rows = await queryWith<DivisiRow>(`SELECT ${COLUMNS} FROM dbo.App_Divisi WHERE DivisiID = @id`, {
		id: Number(id)
	});
	return rows[0] ? mapDivision(rows[0]) : undefined;
}

/** Just the display name — what the session needs, without pulling a whole record. */
export async function getDivisionName(id: string | undefined): Promise<string | undefined> {
	if (!id || !/^\d+$/.test(id)) return undefined;
	const rows = await queryWith<{ Nama: string | null }>(`SELECT Nama FROM dbo.App_Divisi WHERE DivisiID = @id`, {
		id: Number(id)
	});
	return rows[0]?.Nama ?? undefined;
}

// --- Writes ---------------------------------------------------------------

export interface DivisionWrite {
	name: string;
	status: 'active' | 'inactive';
}

export async function insertDivision(input: DivisionWrite, actor: string): Promise<Division> {
	const rows = await queryWith<DivisiRow>(
		`INSERT INTO dbo.App_Divisi (Nama, IsAktif, Urutan, UserCreate, Created)
		 OUTPUT INSERTED.DivisiID, INSERTED.Nama, INSERTED.IsAktif, INSERTED.Urutan
		 SELECT @name, @status, ISNULL(MAX(Urutan), 0) + 10, @actor, GETDATE() FROM dbo.App_Divisi`,
		{ name: input.name, status: input.status === 'active', actor }
	);
	return mapDivision(rows[0]);
}

export async function updateDivisionRow(
	id: string,
	input: DivisionWrite,
	actor: string
): Promise<Division | undefined> {
	if (!/^\d+$/.test(id)) return undefined;
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.App_Divisi
		 SET Nama = @name, IsAktif = @status, UserUpdate = @actor, Updated = GETDATE()
		 WHERE DivisiID = @id;
		 SELECT @@ROWCOUNT AS affected;`,
		{ id: Number(id), name: input.name, status: input.status === 'active', actor }
	);
	if ((rows[0]?.affected ?? 0) === 0) return undefined;
	return findDivisionById(id);
}

export async function deleteDivisionRow(id: string): Promise<boolean> {
	if (!/^\d+$/.test(id)) return false;
	const rows = await queryWith<{ affected: number }>(
		`BEGIN TRY
		   BEGIN TRAN;
		   DELETE FROM dbo.App_DivisiMenu WHERE DivisiID = @id;
		   UPDATE dbo.App_User SET DivisiID = NULL WHERE DivisiID = @id;
		   DELETE FROM dbo.App_Divisi WHERE DivisiID = @id;
		   SELECT @@ROWCOUNT AS affected;
		   COMMIT;
		 END TRY
		 BEGIN CATCH
		   IF @@TRANCOUNT > 0 ROLLBACK;
		   THROW;
		 END CATCH;`,
		{ id: Number(id) }
	);
	return (rows[0]?.affected ?? 0) > 0;
}

// --- Menu template ----------------------------------------------------------
//
// `dbo.App_DivisiMenu` holds the Sub Modul a new user of this Divisi starts with. A row means
// "on" — switching a Sub Modul off deletes it — so the template is simply the set of rows.

/** How many active Sub Modul each Divisi's template switches on — for the Divisi grid. */
export async function getDivisionMenuCounts(): Promise<Map<string, number>> {
	const rows = await query<{ DivisiID: string | number; n: number }>(
		`SELECT dm.DivisiID, COUNT(*) AS n
		 FROM dbo.App_DivisiMenu dm
		 JOIN dbo.App_SubModul sm ON sm.SubModulID = dm.SubModulID
		 JOIN dbo.App_Modul m     ON m.ModulID     = sm.ModulID
		 WHERE sm.IsAktif = 1 AND m.IsAktif = 1
		 GROUP BY dm.DivisiID`
	);
	return new Map(rows.map((r) => [String(r.DivisiID), r.n]));
}

/** The template as a SubModulID → on map, the same shape `getMenuFlags` gives for a user. */
export async function getDivisionMenuFlags(divisionId: string): Promise<Map<string, boolean>> {
	const rows = await queryWith<{ SubModulID: number }>(
		`SELECT SubModulID FROM dbo.App_DivisiMenu WHERE DivisiID = @divisionId`,
		{ divisionId }
	);
	return new Map(rows.map((r) => [String(r.SubModulID), true]));
}

export async function setDivisionMenu(
	divisionId: string,
	menuKey: string,
	isActive: boolean,
	actor: string
): Promise<void> {
	const subModulId = Number(menuKey);
	if (!Number.isInteger(subModulId)) return;
	await queryWith(
		isActive
			? `INSERT INTO dbo.App_DivisiMenu (DivisiID, SubModulID, UserCreate, Created)
			   SELECT @divisionId, @subModulId, @actor, GETDATE()
			   WHERE NOT EXISTS (SELECT 1 FROM dbo.App_DivisiMenu
			                     WHERE DivisiID = @divisionId AND SubModulID = @subModulId)`
			: `DELETE FROM dbo.App_DivisiMenu WHERE DivisiID = @divisionId AND SubModulID = @subModulId`,
		{ divisionId, subModulId, actor }
	);
}

/** Every active Sub Modul of one Modul on or off — the "Semua" checkbox. */
export async function setDivisionModuleMenus(
	divisionId: string,
	moduleKey: string,
	isActive: boolean,
	actor: string
): Promise<void> {
	const modulId = Number(moduleKey);
	if (!Number.isInteger(modulId)) return;
	await queryWith(
		isActive
			? `INSERT INTO dbo.App_DivisiMenu (DivisiID, SubModulID, UserCreate, Created)
			   SELECT @divisionId, sm.SubModulID, @actor, GETDATE()
			   FROM dbo.App_SubModul sm
			   WHERE sm.ModulID = @modulId AND sm.IsAktif = 1
			     AND NOT EXISTS (SELECT 1 FROM dbo.App_DivisiMenu dm
			                     WHERE dm.DivisiID = @divisionId AND dm.SubModulID = sm.SubModulID)`
			: `DELETE dm FROM dbo.App_DivisiMenu dm
			   JOIN dbo.App_SubModul sm ON sm.SubModulID = dm.SubModulID
			   WHERE dm.DivisiID = @divisionId AND sm.ModulID = @modulId`,
		{ divisionId, modulId, actor }
	);
}
