import type { Component } from 'svelte';
import type { MenuGroupLevel, MenuItemRecord, ModuleGroup, ModuleRecord } from '$lib/types';
import { resolveIcon } from './icons';

export interface MenuMatch {
	key: string;
	label: string;
	path: string;
	moduleLabel: string;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	icon: Component<any>;
}

/** Finds the menu entry the given pathname belongs to — an exact match, or a sub-route beneath it
 * (e.g. `/admin/users/123` belongs to the `/admin/users` menu). Shared by the breadcrumb and the
 * open-tabs bar so "which menu is this page part of" stays defined in exactly one place. The
 * longest path wins, so a nested menu (`/sales/so/generate`) isn't claimed by its parent. */
export function findMenuMatch(menu: ModuleGroup[], pathname: string): MenuMatch | null {
	let best: MenuMatch | null = null;
	for (const group of menu) {
		for (const item of group.menus) {
			if (!item.path || (best && item.path.length <= best.path.length)) continue;
			if (pathname === item.path || pathname.startsWith(item.path + '/')) {
				best = { key: item.key, label: item.label, path: item.path, moduleLabel: group.label, icon: group.icon };
			}
		}
	}
	return best;
}

import Database from '@lucide/svelte/icons/database';
import Repeat from '@lucide/svelte/icons/repeat';
import ChartColumn from '@lucide/svelte/icons/chart-column';

/** Icons for the fixed, small Sub Modul grouping (Master/Transaksi/Report) — never for individual "menu" rows, which are database-driven and can grow large. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const MENU_GROUP_ICON: Record<Exclude<MenuGroupLevel, 0>, Component<any>> = {
	1: Database,
	2: Repeat,
	3: ChartColumn
};

/**
 * Join the Modul/Sub Modul catalog (plain, serializable data sent through the
 * root layout's load function) into the `ModuleGroup[]` shape the sidebar
 * renders, resolving each Modul's icon string against the client icon
 * registry and keeping only the Sub Modul entries `menuKeys` allows — plus any menu whose path
 * another allowed menu continues (`/inventory/stok-opname` over `/inventory/stok-opname/entry`):
 * the sidebar shows such a parent as the toggle of its children, so it needs no grant of its own.
 */
export function buildVisibleMenu(
	modules: ModuleRecord[],
	menuItems: MenuItemRecord[],
	menuKeys: string[]
): ModuleGroup[] {
	const allowed = new Set(menuKeys);
	const allowedPaths = menuItems.filter((m) => allowed.has(m.key) && m.path).map((m) => m.path);
	const visible = (menu: MenuItemRecord) => allowed.has(menu.key) || (!!menu.path && allowedPaths.some((p) => p.startsWith(menu.path + '/')));

	return [...modules]
		.sort((a, b) => a.order - b.order)
		.map((mod) => ({
			key: mod.key,
			label: mod.label,
			icon: resolveIcon(mod.icon),
			menus: menuItems
				.filter((menu) => menu.moduleKey === mod.key && visible(menu))
				.sort((a, b) => a.order - b.order)
				.map((menu) => ({
					key: menu.key,
					moduleKey: menu.moduleKey,
					label: menu.label,
					path: menu.path,
					level: menu.level
				}))
		}))
		.filter((group) => group.menus.length > 0);
}

/**
 * Administrator isn't a real Modul (it's gated by `User.isAdmin`, not the
 * Modul/Sub Modul catalog), so its nav entry is built statically here and
 * appended client-side for admins instead of coming through `buildVisibleMenu`.
 */
export function buildAdminMenuGroup(): ModuleGroup {
	return {
		key: 'admin',
		label: 'Administrator',
		icon: resolveIcon('shield-check'),
		menus: [
			{ key: 'admin.divisi', moduleKey: 'admin', label: 'Divisi', path: '/admin/divisi', level: 0 },
			{ key: 'admin.roles', moduleKey: 'admin', label: 'Modul & Sub Modul', path: '/admin/roles', level: 0 },
			{ key: 'admin.users', moduleKey: 'admin', label: 'Manajemen User', path: '/admin/users', level: 0 }
		]
	};
}
