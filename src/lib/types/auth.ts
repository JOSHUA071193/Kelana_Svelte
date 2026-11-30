import type { Component } from 'svelte';

/**
 * Slug/code of a Modul. Was once a fixed union of the 6 seed modules; now a
 * plain string because Modul is CRUD-managed master data and new ones can be
 * created at any time.
 */
export type ModuleKey = string;

/**
 * Sub-group a menu item (a "Sub Modul") belongs to within its module:
 * 0 = no group (renders directly under the module), 1 = Master, 2 = Transaksi, 3 = Report.
 */
export type MenuGroupLevel = 0 | 1 | 2 | 3;

export const MENU_GROUP_LABEL: Record<Exclude<MenuGroupLevel, 0>, string> = {
	1: 'Master',
	2: 'Transaksi',
	3: 'Report'
};

export const MENU_GROUP_ORDER: Exclude<MenuGroupLevel, 0>[] = [1, 2, 3];

/**
 * A single navigable page ("menu" / "Sub Modul"). Deliberately has no icon of
 * its own — these will be database-driven and can grow to a large number of
 * rows, so only the fixed, small sets (Modul, and the Master/Transaksi/Report
 * Sub Modul grouping) carry icons.
 */
export interface MenuItem {
	key: string;
	moduleKey: ModuleKey;
	label: string;
	path: string;
	level: MenuGroupLevel;
}

/** "Modul" — the top-level catalog entry (Master Data, Sales, Inventory, ...) with its Sub Modul (menu) list. */
export interface ModuleGroup {
	key: ModuleKey;
	label: string;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	icon: Component<any>;
	menus: MenuItem[];
}

export interface User {
	id: string;
	username: string;
	/** Only present on inbound form input; user records read back from the database never carry it. */
	password?: string;
	name: string;
	/** Which Modul this user can access. A user can have several modules. */
	moduleKeys: ModuleKey[];
	avatarColor: string;
	/** Data URL of an uploaded profile photo. Falls back to initials-on-`avatarColor` when unset. */
	avatarUrl?: string;
	status: 'active' | 'inactive';
	/** Grants the Administrator section plus every active Sub Modul — an admin's menu access needs no setting. */
	isAdmin: boolean;
	/** Sees every salesman in the sales reports, like an admin (the old MKT_SU role); otherwise their own and those under them. */
	seeAllSalesmen: boolean;
	/** References a Division record (see $lib/server/services/divisions) — optional, a user may not have one assigned. */
	divisionId?: string;
}

/** Per-user toggle of which Sub Modul (menu item) is active — configured per user, not per Modul. */
export interface UserMenuPermission {
	userId: string;
	menuKey: string;
	isActive: boolean;
}

export interface SessionUser {
	id: string;
	username: string;
	name: string;
	moduleKeys: ModuleKey[];
	avatarColor: string;
	avatarUrl?: string;
	isAdmin: boolean;
	/** Resolved from `User.divisionId` at session-fetch time so pages don't need a separate lookup just to show it. */
	divisionName?: string;
}
