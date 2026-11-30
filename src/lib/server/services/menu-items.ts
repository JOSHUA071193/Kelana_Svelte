import type { EntityStatus, MenuGroupLevel, MenuItemRecord } from '$lib/types';
import {
	getMenuItems,
	insertSubModul,
	updateSubModulRow,
	deleteSubModulRow,
	subModulPathTaken,
	reorderSubModulRows
} from '$lib/server/repositories/menu';

/**
 * "Sub Modul" master data, backed by `dbo.App_SubModul` via `$lib/server/repositories/menu`.
 * The `Path` column is auto-generated from the Modul + label; drag-and-drop order is stored
 * in `Urutan`, renumbered 10, 20, 30... per Modul on every insert/move.
 */

export async function getAllMenuItems(): Promise<MenuItemRecord[]> {
	return getMenuItems();
}

export type MenuItemInput = {
	moduleKey: string;
	label: string;
	level: MenuGroupLevel;
	status: EntityStatus;
	/** Edit only — a hand-set path; omitted keeps the current one. */
	path?: string;
};

/** `/master/salesman`: lower-case segments of letters, digits and dashes. */
const PATH_PATTERN = /^(\/[a-z0-9]+(?:-[a-z0-9]+)*)+$/;

export async function createMenuItem(
	input: MenuItemInput,
	position: number
): Promise<{ ok: true; menuItem: MenuItemRecord } | { ok: false; error: string }> {
	const menuItem = await insertSubModul(input, position);
	return { ok: true, menuItem };
}

export async function updateMenuItem(
	id: string,
	input: MenuItemInput,
	position: number
): Promise<{ ok: true; menuItem: MenuItemRecord } | { ok: false; error: string }> {
	if (input.path) {
		if (!PATH_PATTERN.test(input.path)) {
			return { ok: false, error: 'Path harus diawali "/" dan hanya berisi huruf kecil, angka, "-" dan "/" (contoh: /master/salesman).' };
		}
		if (input.path.length > 200) return { ok: false, error: 'Path terlalu panjang.' };
		if (await subModulPathTaken(input.path, id)) {
			return { ok: false, error: `Path ${input.path} sudah dipakai sub modul lain.` };
		}
	}
	const menuItem = await updateSubModulRow(id, input, position);
	if (!menuItem) return { ok: false, error: 'Sub Modul tidak ditemukan.' };
	return { ok: true, menuItem };
}

export async function deleteMenuItem(
	id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
	const ok = await deleteSubModulRow(id);
	if (!ok) return { ok: false, error: 'Sub Modul tidak ditemukan.' };
	return { ok: true };
}

/** Drag-and-drop reorder within one Modul: `orderedIds` is that Modul's Sub Modul ids in their new order. */
export async function reorderMenuItems(moduleKey: string, orderedIds: string[]): Promise<boolean> {
	if (!moduleKey || orderedIds.length === 0) return false;
	await reorderSubModulRows(moduleKey, orderedIds);
	return true;
}
