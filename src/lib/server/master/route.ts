import { error, fail, type Actions, type ServerLoadEvent } from '@sveltejs/kit';
import type { MasterRow, MasterTabMeta } from '$lib/master/types';
import type { PaginatedResult } from '$lib/types';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId } from '$lib/server/member';
import { findMasterPage, type MasterDef, type MasterPageDef } from './defs';
import { insertMaster, listMaster, MasterError, removeMaster, toTabMeta, updateMaster, type MasterValues } from './repository';

/**
 * load + actions for a simple master page. A route is then two lines:
 *
 *   export const { load, actions } = masterRoute('/inventory/master/gudang');
 */

function tabOf(page: MasterPageDef, id: string | null): MasterDef {
	return page.tabs.find((t) => t.id === id) ?? page.tabs[0];
}

/** Validates one form post against the master's fields. Returns an error message or the values. */
function parseValues(def: MasterDef, form: FormData, creating: boolean): MasterValues | string {
	const values: MasterValues = {};
	if (creating && def.key.kind !== 'identity') {
		const key = String(form.get(def.key.name) ?? '').trim().toUpperCase();
		if (def.key.kind === 'manual' && !key) return `${def.key.label} wajib diisi.`;
		if (def.key.length && key.length > def.key.length) return `${def.key.label} maksimal ${def.key.length} karakter.`;
		values[def.key.name] = key;
	}
	for (const f of def.fields) {
		const raw = form.get(f.name);
		if (f.type === 'bool') {
			values[f.name] = raw === 'true' || raw === 'on';
			continue;
		}
		let v = String(raw ?? '').trim();
		if (f.uppercase) v = v.toUpperCase();
		if (f.required && !v) return `${f.label} wajib diisi.`;
		if (f.length && v.length > f.length) return `${f.label} maksimal ${f.length} karakter.`;
		if (f.type === 'select' && v && !f.options?.some((o) => o.value === v)) return `${f.label} tidak valid.`;
		values[f.name] = v;
	}
	return values;
}

export interface MasterPageData {
	title: string;
	tabs: { id: string; title: string }[];
	tab: MasterTabMeta;
	memberId: number;
	result: PaginatedResult<MasterRow>;
}

export function masterRoute(path: string): {
	load: (event: ServerLoadEvent) => Promise<MasterPageData>;
	actions: Actions;
} {
	const page = findMasterPage(path);
	if (!page) throw new Error(`Master tidak terdaftar: ${path}`);

	const load = async ({ url, locals }: ServerLoadEvent): Promise<MasterPageData> => {
		if (!locals.user) error(401);
		const def = tabOf(page, url.searchParams.get('tab'));
		const memberId = await getMemberId(locals.user.username);
		return {
			title: page.title,
			tabs: page.tabs.map((t) => ({ id: t.id, title: t.title })),
			tab: toTabMeta(def),
			memberId,
			result: await listMaster(def, memberId, parseTableParams(url))
		};
	};

	const run = async (work: () => Promise<Record<string, unknown> | ReturnType<typeof fail>>) => {
		try {
			return await work();
		} catch (err) {
			if (err instanceof MasterError) return fail(400, { error: err.message });
			console.error('[master]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	};

	const actions: Actions = {
		save: async ({ request, url, locals }) => {
			if (!locals.user) error(401);
			const def = tabOf(page, url.searchParams.get('tab'));
			const form = await request.formData();
			const id = String(form.get('id') ?? '');
			const values = parseValues(def, form, !id);
			if (typeof values === 'string') return fail(400, { error: values });
			const memberId = await getMemberId(locals.user.username);
			const actor = locals.user.username;
			return run(async () => {
				if (!id) return { success: true, focusId: await insertMaster(def, memberId, values, actor) };
				if (!(await updateMaster(def, memberId, id, values, actor))) return fail(404, { error: 'Data tidak ditemukan.' });
				return { success: true, focusId: id };
			});
		},
		remove: async ({ request, url, locals }) => {
			if (!locals.user) error(401);
			const def = tabOf(page, url.searchParams.get('tab'));
			const id = String((await request.formData()).get('id') ?? '');
			if (!id) return fail(400, { error: 'Data tidak valid.' });
			const memberId = await getMemberId(locals.user.username);
			return run(async () => {
				if (!(await removeMaster(def, memberId, id, locals.user!.username))) return fail(404, { error: 'Data tidak ditemukan.' });
				return { success: true };
			});
		}
	};

	return { load, actions };
}
