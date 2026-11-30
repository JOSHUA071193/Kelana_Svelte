import { getCatalog } from '$lib/server/repositories/menu';

/**
 * Modul & Sub Modul access tree shared by the user detail screen and the Divisi template
 * screen: every active Sub Modul, grouped by active Modul, with its on/off state from `flags`
 * (SubModulID → on). A Modul shows as enabled when at least one of its Sub Modul is on —
 * module membership is derived, not stored.
 */
export async function buildMenuMatrix(flags: Map<string, boolean>) {
	const { modules, menuItems } = await getCatalog();

	return modules
		.filter((mod) => mod.status === 'active')
		.sort((a, b) => a.order - b.order)
		.map((mod) => {
			const menus = menuItems
				.filter((menu) => menu.moduleKey === mod.key && menu.status === 'active')
				.sort((a, b) => a.order - b.order)
				.map((menu) => ({
					key: menu.key,
					label: menu.label,
					level: menu.level,
					isActive: flags.get(menu.key) ?? false
				}));
			return {
				key: mod.key,
				label: mod.label,
				moduleEnabled: menus.some((m) => m.isActive),
				menus
			};
		});
}

export type MenuMatrix = Awaited<ReturnType<typeof buildMenuMatrix>>;
