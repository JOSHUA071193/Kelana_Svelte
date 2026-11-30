import { error, fail, type Actions, type ServerLoadEvent } from '@sveltejs/kit';
import type { MasterOption, MasterRow, MasterTabMeta } from '$lib/master/types';
import type { PaginatedResult } from '$lib/types';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import type { MemberInfo } from '$lib/types/member';
import { findMasterPage, type MasterDef, type MasterPageDef } from './defs';
import {
	getMasterRow,
	insertMaster,
	listMaster,
	lookupOptions,
	MasterError,
	removeMaster,
	toTabMeta,
	updateMaster,
	type MasterValues
} from './repository';

/**
 * load + actions for a simple master page. A route is then two lines:
 *
 *   export const { load, actions } = masterRoute('/inventory/master/gudang');
 *
 * A page with several tables shows them all at once, laid out like the old page (side by side
 * or stacked). Each grid keeps its search/sort/page in the URL under its own prefix
 * (`divisi_page`, `group_search`, …), and every form post names its grid in a `tab` field.
 */

/** The URL prefix of a grid: none when it's the page's only one. */
const prefixOf = (page: MasterPageDef, def: MasterDef) => (page.tabs.length > 1 ? `${def.id}_` : '');

function gridOf(page: MasterPageDef, id: string | null): MasterDef {
	return page.tabs.find((t) => t.id === id) ?? page.tabs[0];
}

/** Validates one form post against the master's fields. Returns an error message or the values. */
function parseValues(
	def: MasterDef,
	form: FormData,
	creating: boolean,
	lookups: Record<string, MasterOption[]>,
	current: MasterRow | null
): MasterValues | string {
	const values: MasterValues = {};
	if (creating && def.key.kind !== 'identity') {
		const key = String(form.get(def.key.name) ?? '').trim().toUpperCase();
		if (def.key.kind === 'manual' && !key) return `${def.key.label} wajib diisi.`;
		if (def.key.length && key.length > def.key.length) return `${def.key.label} maksimal ${def.key.length} karakter.`;
		values[def.key.name] = key;
	}
	for (const f of def.fields) {
		const options = f.lookup ? (lookups[f.name] ?? []) : f.options;
		// Not in the create form: the old rule's starting value.
		if (creating && f.createForm === false) {
			values[f.name] = f.defaultFirst ? (options?.[0]?.value ?? '') : (f.default ?? (f.type === 'bool' ? false : ''));
			continue;
		}
		const raw = form.get(f.name);
		if (f.type === 'bool') {
			values[f.name] = raw === 'true' || raw === 'on';
			continue;
		}
		let v = String(raw ?? '').trim();
		if (f.type === 'password' && !creating && !v) continue; // blank = keep the stored one
		if (f.uppercase) v = v.toUpperCase();
		if (f.required && !v) return `${f.label} wajib diisi.`;
		if (f.length && v.length > f.length) return `${f.label} maksimal ${f.length} karakter.`;
		if (f.type === 'select' && v && !options?.some((o) => o.value === v)) {
			// An old code the master no longer has may stay as it is.
			const keep = current ? String(current[f.name] ?? '') : '';
			if (!(keep && v === keep)) return `${f.label} tidak valid.`;
		}
		values[f.name] = f.nullable && v === '' ? null : v;
	}
	return values;
}

export interface MasterGridData {
	tab: MasterTabMeta;
	/** URL parameter prefix for this grid's DataTable. */
	prefix: string;
	result: PaginatedResult<MasterRow>;
}

export interface MasterPageData {
	title: string;
	/** How several grids sit on the page (one grid ignores it). */
	layout: 'columns' | 'rows';
	grids: MasterGridData[];
	memberId: number;
	member: MemberInfo | null;
}

export function masterRoute(path: string): {
	load: (event: ServerLoadEvent) => Promise<MasterPageData>;
	actions: Actions;
} {
	const page = findMasterPage(path);
	if (!page) throw new Error(`Master tidak terdaftar: ${path}`);

	const load = async ({ url, locals }: ServerLoadEvent): Promise<MasterPageData> => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const [member, options, ...results] = await Promise.all([
			// Mata Uang is global, like the old page, which has no MEMBER strip.
			page.tabs.some((t) => t.memberColumn) ? getMemberInfo(memberId) : Promise.resolve(null),
			Promise.all(page.tabs.map((def) => lookupOptions(def, memberId))),
			...page.tabs.map((def) => listMaster(def, memberId, parseTableParams(url, prefixOf(page, def), 15)))
		]);
		const tabMeta = (def: MasterDef, i: number): MasterTabMeta => {
			const meta = toTabMeta(def);
			const lookups = (options as Record<string, MasterOption[]>[])[i];
			return { ...meta, fields: meta.fields.map((f) => (lookups[f.name] ? { ...f, options: lookups[f.name] } : f)) };
		};
		return {
			title: page.title,
			layout: page.layout ?? 'rows',
			grids: page.tabs.map((def, i) => ({ tab: tabMeta(def, i), prefix: prefixOf(page, def), result: results[i] as PaginatedResult<MasterRow> })),
			memberId,
			member: member as MemberInfo | null
		};
	};

	const run = async (work: () => Promise<Record<string, unknown> | ReturnType<typeof fail>>) => {
		try {
			return await work();
		} catch (err) {
			if (err instanceof MasterError) {
				console.warn(`[master] ${path} ditolak: ${err.message}`);
				return fail(400, { error: err.message });
			}
			console.error('[master]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	};

	const actions: Actions = {
		save: async ({ request, locals }) => {
			if (!locals.user) error(401);
			const form = await request.formData();
			const def = gridOf(page, String(form.get('tab') ?? ''));
			const id = String(form.get('id') ?? '');
			const memberId = await getMemberId(locals.user.username);
			const hasLookup = def.fields.some((f) => f.lookup);
			const [lookups, current] = await Promise.all([
				hasLookup ? lookupOptions(def, memberId) : Promise.resolve({}),
				id && hasLookup ? getMasterRow(def, memberId, id) : Promise.resolve(null)
			]);
			const values = parseValues(def, form, !id, lookups, current);
			if (typeof values === 'string') {
				console.warn(`[master] ${path} [${def.id}] ${id ? 'edit ' + id : 'tambah'} ditolak: ${values}`);
				return fail(400, { error: values });
			}
			const actor = locals.user.username;
			return run(async () => {
				if (!id) return { success: true, focusId: await insertMaster(def, memberId, values, actor) };
				if (!(await updateMaster(def, memberId, id, values, actor))) return fail(404, { error: 'Data tidak ditemukan.' });
				return { success: true, focusId: id };
			});
		},
		remove: async ({ request, locals }) => {
			if (!locals.user) error(401);
			const form = await request.formData();
			const def = gridOf(page, String(form.get('tab') ?? ''));
			const id = String(form.get('id') ?? '');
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
