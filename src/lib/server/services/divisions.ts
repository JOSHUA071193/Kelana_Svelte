import type { Division, PaginatedResult, PaginationParams } from '$lib/types';
import {
	listDivisions,
	findDivisionById,
	insertDivision,
	updateDivisionRow,
	deleteDivisionRow,
	getDivisionMenuCounts,
	getDivisionMenuFlags,
	setDivisionMenu,
	setDivisionModuleMenus
} from '$lib/server/repositories/divisions';
import { buildMenuMatrix } from './menu-matrix';
import { defaultSort, distinctValues, paginate } from './paginate';
import type { DistinctResult } from '$lib/table-filter';

/**
 * Divisi master data. Rows live in the app's own `dbo.App_Divisi` table; this service is a thin, app-shaped layer over
 * `$lib/server/repositories/divisions`. The table is small, so listing pulls
 * every row and paginates/searches in memory with the shared `paginate` helper.
 */

const searchFields = (d: Division) => [d.code, d.name];

/** The grid also shows how many Sub Modul each Divisi's menu template switches on. */
async function listWithMenuCounts(): Promise<Division[]> {
	const [divisions, counts] = await Promise.all([listDivisions(), getDivisionMenuCounts()]);
	return divisions.map((d) => ({ ...d, menuCount: counts.get(d.id) ?? 0 }));
}

export async function getDivisions(params: PaginationParams): Promise<PaginatedResult<Division>> {
	return paginate(await listWithMenuCounts(), params, { searchFields, sort: defaultSort });
}

/** The grid's free-text columns — the only ones whose values the checklist may list. */
const DISTINCT_COLUMNS = new Set(['code', 'name']);

/** Checklist values for one grid column, across every division the list's search and other filters keep. */
export async function getDivisionDistinct(
	params: PaginationParams,
	column: string,
	q: string
): Promise<DistinctResult> {
	if (!DISTINCT_COLUMNS.has(column)) return { options: [], total: 0, truncated: false };
	return distinctValues(await listDivisions(), params, column, q, searchFields);
}

export async function getAllDivisions(): Promise<Division[]> {
	return listDivisions();
}

export async function getDivisionOptions() {
	return (await listDivisions())
		.filter((d) => d.status === 'active')
		// menuCount: how many Sub Modul the Divisi's default access holds, so the user form can
		// warn before applying an empty one.
		.map((d) => ({ value: d.id, label: d.name, menuCount: d.menuCount ?? 0 }));
}

export async function getDivisionById(id: string | undefined): Promise<Division | undefined> {
	return findDivisionById(id);
}

export type DivisionInput = Omit<Division, 'id' | 'code' | 'createdAt'>;

export async function createDivision(input: DivisionInput, actor = 'system'): Promise<Division> {
	return insertDivision(input, actor);
}

export async function updateDivision(
	id: string,
	input: DivisionInput,
	actor = 'system'
): Promise<Division | undefined> {
	return updateDivisionRow(id, input, actor);
}

export async function deleteDivision(id: string): Promise<boolean> {
	return deleteDivisionRow(id);
}

// --- Menu template (App_DivisiMenu) ------------------------------------------

/** The template as the same Modul → Sub Modul tree the user detail screen edits. */
export async function getDivisionMenuMatrix(id: string) {
	return buildMenuMatrix(await getDivisionMenuFlags(id));
}

export async function setDivisionMenuActive(
	id: string,
	menuKey: string,
	isActive: boolean,
	actor = 'system'
): Promise<boolean> {
	await setDivisionMenu(id, menuKey, isActive, actor);
	return true;
}

export async function setAllDivisionMenusForModule(
	id: string,
	moduleKey: string,
	isActive: boolean,
	actor = 'system'
): Promise<boolean> {
	await setDivisionModuleMenus(id, moduleKey, isActive, actor);
	return true;
}
