import type { EntityStatus, ModuleRecord } from '$lib/types';
import {
	getModules,
	insertModule,
	updateModuleRow,
	deleteModuleRow,
	reorderModuleRows
} from '$lib/server/repositories/menu';

/**
 * "Modul" master data, backed by `dbo.App_Modul` via `$lib/server/repositories/menu`.
 * The repository owns the process-level cache and calls `invalidateMenuCache()` after
 * every write, so the sidebar and route guard pick changes up on the next request.
 */

export async function listModules(): Promise<ModuleRecord[]> {
	return getModules();
}

export async function getModuleOptions() {
	return (await getModules())
		.filter((m) => m.status === 'active')
		.map((m) => ({ value: m.key, label: m.label }));
}

export type ModuleInput = { label: string; icon: string; status: EntityStatus };

export async function createModule(
	input: ModuleInput
): Promise<{ ok: true; module: ModuleRecord } | { ok: false; error: string }> {
	const module = await insertModule(input);
	return { ok: true, module };
}

export async function updateModule(
	id: string,
	input: ModuleInput
): Promise<{ ok: true; module: ModuleRecord } | { ok: false; error: string }> {
	const module = await updateModuleRow(id, input);
	if (!module) return { ok: false, error: 'Modul tidak ditemukan.' };
	return { ok: true, module };
}

/** Deleting a Modul cascades to its Sub Modul and their per-user permission rows. */
export async function deleteModule(
	id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
	const ok = await deleteModuleRow(id);
	if (!ok) return { ok: false, error: 'Modul tidak ditemukan.' };
	return { ok: true };
}

/** Drag-and-drop reorder: `orderedIds` is the full list of Modul ids in their new display order. */
export async function reorderModules(orderedIds: string[]): Promise<boolean> {
	if (orderedIds.length === 0) return false;
	await reorderModuleRows(orderedIds);
	return true;
}
