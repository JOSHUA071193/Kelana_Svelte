import type { EntityStatus } from './common';
import type { MenuGroupLevel } from './auth';

/** "Modul" master data row — the top-level catalog entry (Master Data, Sales, Inventory, ...). */
export interface ModuleRecord {
	id: string;
	key: string;
	label: string;
	/** Icon registry key (see $lib/config/icons) — never a component reference, so this stays serializable. */
	icon: string;
	order: number;
	status: EntityStatus;
}

/** "Sub Modul" master data row — a single navigable page, owned by one Modul. */
export interface MenuItemRecord {
	id: string;
	key: string;
	moduleKey: string;
	label: string;
	path: string;
	level: MenuGroupLevel;
	order: number;
	status: EntityStatus;
}
