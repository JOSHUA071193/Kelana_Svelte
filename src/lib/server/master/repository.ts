import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { MasterFieldMeta, MasterOption, MasterRow, MasterTabMeta } from '$lib/master/types';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { MasterDef } from './defs';

/**
 * Generic CRUD over one simple master table. Identifiers come only from `MasterDef` (trusted
 * constants); every value is a bound parameter.
 */

const q = (column: string) => `[${column}]`;

function escapeLike(value: string): string {
	return value.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
}

/** The grid/form description sent to the browser. */
export function toTabMeta(def: MasterDef): MasterTabMeta {
	const key: MasterFieldMeta = {
		name: def.key.name,
		label: def.key.label,
		type: 'text',
		length: def.key.length,
		required: def.key.kind === 'manual',
		uppercase: true,
		isKey: true,
		grid: def.key.kind !== 'identity' || def.key.grid === true,
		form: def.key.kind !== 'identity',
		autoHint: def.key.kind === 'auto' ? `Kosongkan untuk nomor otomatis (${def.key.autoPrefix}…)` : undefined
	};
	return {
		id: def.id,
		title: def.title,
		fields: [key, ...def.fields.map(({ column: _c, unique: _u, lookup: _l, nullable: _n, ...meta }) => meta)],
		softDelete: Boolean(def.activeColumn),
		identityKey: def.key.kind === 'identity'
	};
}

/** The options of every `lookup` field, read from its master within the member. */
export async function lookupOptions(def: MasterDef, memberId: number): Promise<Record<string, MasterOption[]>> {
	const out: Record<string, MasterOption[]> = {};
	await Promise.all(
		def.fields
			.filter((f) => f.lookup)
			.map(async (f) => {
				const l = f.lookup!;
				const rows = await queryWith<{ v: unknown; l: unknown }>(
					`SELECT ${q(l.value)} AS v, ${q(l.label)} AS l FROM dbo.${q(l.table)} WHERE [MemberID] = @memberId ORDER BY ${q(l.value)}`,
					{ memberId }
				);
				out[f.name] = rows.map((r) => ({ value: String(r.v ?? '').trim(), label: String(r.l ?? r.v ?? '').trim() }));
			})
	);
	return out;
}

/** One stored row, for checks against its current values (a lookup code the master lost). */
export async function getMasterRow(def: MasterDef, memberId: number, key: string): Promise<MasterRow | null> {
	if (def.key.kind === 'identity' && !/^\d+$/.test(key)) return null;
	const { where, bound } = keyWhere(def, memberId, key);
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${selectList(def)} FROM dbo.${q(def.table)} ${where}`, bound);
	return rows[0] ? mapRow(def, rows[0]) : null;
}

function columnMap(def: MasterDef): SqlColumnMap {
	const map: SqlColumnMap = { [def.key.name]: q(def.key.column) };
	for (const f of def.fields) {
		if (f.type === 'password') continue; // not sortable or filterable from the URL
		map[f.name] = f.type === 'bool' ? `CASE WHEN ISNULL(${q(f.column)}, 0) = 1 THEN 'yes' ELSE 'no' END` : q(f.column);
	}
	return map;
}

/** Member scope plus the master's fixed slice — the part of WHERE every statement shares. */
function scope(def: MasterDef, memberId: number): { clauses: string[]; bound: Record<string, unknown> } {
	const clauses: string[] = [];
	const bound: Record<string, unknown> = {};
	if (def.memberColumn) {
		clauses.push(`${q(def.memberColumn)} = @memberId`);
		bound.memberId = memberId;
	}
	if (def.where) clauses.push(def.where);
	return { clauses, bound };
}

function listWhere(def: MasterDef, memberId: number, params: PaginationParams) {
	const base = scope(def, memberId);
	const filter = buildFilterSql(params.filters, columnMap(def));
	const clauses = [...base.clauses, ...filter.clauses];
	const bound = { ...base.bound, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		const cols = [def.key.column, ...def.fields.filter((f) => f.type !== 'bool' && f.type !== 'password').map((f) => f.column)];
		clauses.push(`(${cols.map((c) => `ISNULL(CONVERT(nvarchar(4000), ${q(c)}), '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', bound };
}

/**
 * The default order plus the key as a final tie-breaker — split into terms and de-duplicated,
 * since for most code + name masters the default order *is* the key, and SQL Server refuses
 * the same column twice in one ORDER BY.
 */
function orderBy(def: MasterDef, params: PaginationParams): string {
	const bare = (term: string) => term.replace(/\s+(ASC|DESC)\s*$/i, '').trim().toLowerCase();
	const terms: string[] = [];
	for (const term of [...def.orderBy.split(','), q(def.key.column)].map((t) => t.trim())) {
		if (!terms.some((t) => bare(t) === bare(term))) terms.push(term);
	}
	return buildOrderBy({ map: columnMap(def), sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: terms });
}

function selectList(def: MasterDef): string {
	// A password never leaves the server.
	return [`${q(def.key.column)} AS [__key]`, ...def.fields.filter((f) => f.type !== 'password').map((f) => `${q(f.column)} AS [${f.name}]`)].join(', ');
}

function mapRow(def: MasterDef, r: Record<string, unknown>): MasterRow {
	const id = String(r.__key ?? '').trim();
	const row: MasterRow = { id, [def.key.name]: id };
	for (const f of def.fields) {
		if (f.type === 'password') continue;
		const v = r[f.name];
		row[f.name] = f.type === 'bool' ? v === true || v === 1 : v == null ? '' : String(v).trim();
	}
	return row;
}

async function listPage(def: MasterDef, memberId: number, params: PaginationParams, page: number, pageSize: number) {
	const { where, bound } = listWhere(def, memberId, params);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${selectList(def)}, COUNT(*) OVER() AS [__total]
		 FROM dbo.${q(def.table)} ${where}
		 ORDER BY ${orderBy(def, params)}
		 OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	if (rows.length > 0) return { rows: rows.map((r) => mapRow(def, r)), total: Number(rows[0].__total ?? rows.length) };
	const counted = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.${q(def.table)} ${where}`, bound);
	return { rows: [], total: Number(counted[0]?.n ?? 0) };
}

async function findPage(def: MasterDef, memberId: number, params: PaginationParams, focusId: string, pageSize: number) {
	const { where, bound } = listWhere(def, memberId, params);
	const rows = await queryWith<{ rn: number }>(
		`SELECT rn FROM (
		   SELECT ${q(def.key.column)} AS k, ROW_NUMBER() OVER (ORDER BY ${orderBy(def, params)}) AS rn
		   FROM dbo.${q(def.table)} ${where}
		 ) z WHERE CONVERT(nvarchar(100), z.k) = @focusId`,
		{ ...bound, focusId }
	);
	const rn = Number(rows[0]?.rn ?? 0);
	return rn > 0 ? Math.floor((rn - 1) / pageSize) + 1 : null;
}

export async function listMaster(def: MasterDef, memberId: number, params: PaginationParams): Promise<PaginatedResult<MasterRow>> {
	const pageSize = Math.min(500, Math.max(1, params.pageSize || 20));
	let page = Math.max(1, params.page || 1);
	if (params.focusId) page = (await findPage(def, memberId, params, params.focusId, pageSize)) ?? page;

	let { rows, total } = await listPage(def, memberId, params, page, pageSize);
	let totalPages = Math.max(1, Math.ceil(total / pageSize));
	if (rows.length === 0 && total > 0 && page > totalPages) {
		page = totalPages;
		({ rows, total } = await listPage(def, memberId, params, page, pageSize));
		totalPages = Math.max(1, Math.ceil(total / pageSize));
	}
	return { rows, total, page, pageSize, totalPages };
}

// --- Writes -----------------------------------------------------------------------------

/** A field left out (undefined) is not written — a blank password on edit. */
export type MasterValues = Record<string, string | boolean | null | undefined>;

export class MasterError extends Error {}

/** Key condition for one row (member scope + slice + key). */
function keyWhere(def: MasterDef, memberId: number, key: string): { where: string; bound: Record<string, unknown> } {
	const s = scope(def, memberId);
	return {
		where: `WHERE ${[...s.clauses, `${q(def.key.column)} = @key`].join(' AND ')}`,
		bound: { ...s.bound, key: def.key.kind === 'identity' ? Number(key) : key }
	};
}

async function exists(def: MasterDef, memberId: number, key: string): Promise<boolean> {
	if (def.key.kind === 'identity' && !/^\d+$/.test(key)) return false;
	const { where, bound } = keyWhere(def, memberId, key);
	const rows = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.${q(def.table)} ${where}`, bound);
	return Number(rows[0]?.n ?? 0) > 0;
}

async function assertUnique(def: MasterDef, memberId: number, values: MasterValues, exceptKey?: string) {
	for (const f of def.fields.filter((x) => x.unique)) {
		const s = scope(def, memberId);
		const clauses = [...s.clauses, `${q(f.column)} = @value`];
		const bound: Record<string, unknown> = { ...s.bound, value: values[f.name] };
		if (exceptKey !== undefined) {
			clauses.push(`${q(def.key.column)} <> @except`);
			bound.except = def.key.kind === 'identity' ? Number(exceptKey) : exceptKey;
		}
		const rows = await queryWith<{ n: number }>(
			`SELECT COUNT(*) AS n FROM dbo.${q(def.table)} WHERE ${clauses.join(' AND ')}`,
			bound
		);
		if (Number(rows[0]?.n ?? 0) > 0) throw new MasterError(`${f.label} "${values[f.name]}" sudah dipakai.`);
	}
}

/**
 * Next generated key, the old `New` rule's way: prefix + (highest number after the prefix + 1),
 * over the whole table like the old rule (so numbers never collide across members either).
 */
async function nextAutoKey(def: MasterDef): Promise<string> {
	const prefix = def.key.autoPrefix ?? '';
	const rows = await queryWith<{ n: number | null }>(
		`SELECT MAX(TRY_CAST(SUBSTRING(${q(def.key.column)}, @start, 50) AS int)) AS n
		 FROM dbo.${q(def.table)} WHERE ${q(def.key.column)} LIKE @like`,
		{ start: prefix.length + 1, like: `${escapeLike(prefix)}%` }
	);
	return `${prefix}${Number(rows[0]?.n ?? 0) + 1}`;
}

/** Returns the new record's key. */
export async function insertMaster(def: MasterDef, memberId: number, values: MasterValues, actor: string): Promise<string> {
	let key = def.key.kind === 'identity' ? '' : String(values[def.key.name] ?? '');
	if (def.key.kind === 'auto' && !key) key = await nextAutoKey(def);
	if (def.key.kind !== 'identity') {
		if (!key) throw new MasterError(`${def.key.label} wajib diisi.`);
		if (await exists(def, memberId, key)) throw new MasterError(`${def.key.label} "${key}" sudah ada.`);
	}
	await assertUnique(def, memberId, values);

	const cols: string[] = [];
	const vals: string[] = [];
	const bound: Record<string, unknown> = {};
	const add = (column: string, value: unknown, raw?: string) => {
		const p = `p${cols.length}`;
		cols.push(q(column));
		vals.push(raw ?? `@${p}`);
		if (raw === undefined) bound[p] = value;
	};
	if (def.memberColumn) add(def.memberColumn, memberId);
	if (def.key.kind !== 'identity') add(def.key.column, key);
	for (const f of def.fields) if (values[f.name] !== undefined) add(f.column, values[f.name]);
	for (const [c, v] of Object.entries(def.insertFixed ?? {})) add(c, v);
	if (def.audit.createUser) add(def.audit.createUser, actor);
	if (def.audit.createDate) add(def.audit.createDate, null, 'GETDATE()');

	const rows = await queryWith<{ k: unknown }>(
		// OUTPUT … INTO: a plain OUTPUT clause is refused on tables with triggers, which the old
		// database may have.
		`DECLARE @out TABLE (k nvarchar(100));
		 INSERT INTO dbo.${q(def.table)} (${cols.join(', ')})
		 OUTPUT CONVERT(nvarchar(100), INSERTED.${q(def.key.column)}) INTO @out
		 VALUES (${vals.join(', ')});
		 SELECT k FROM @out;`,
		bound
	);
	return String(rows[0]?.k ?? key).trim();
}

export async function updateMaster(def: MasterDef, memberId: number, key: string, values: MasterValues, actor: string): Promise<boolean> {
	if (!(await exists(def, memberId, key))) return false;
	await assertUnique(def, memberId, values, key);
	const { where, bound } = keyWhere(def, memberId, key);
	const sets: string[] = [];
	def.fields.forEach((f, i) => {
		if (values[f.name] === undefined) return;
		sets.push(`${q(f.column)} = @v${i}`);
		bound[`v${i}`] = values[f.name];
	});
	if (def.audit.editUser) {
		sets.push(`${q(def.audit.editUser)} = @actor`);
		bound.actor = actor;
	}
	if (def.audit.editDate) sets.push(`${q(def.audit.editDate)} = GETDATE()`);
	if (sets.length === 0) return true;
	await queryWith(`UPDATE dbo.${q(def.table)} SET ${sets.join(', ')} ${where}`, bound);
	return true;
}

/** Switches the record off (`activeColumn`) or deletes it. */
export async function removeMaster(def: MasterDef, memberId: number, key: string, actor: string): Promise<boolean> {
	if (!(await exists(def, memberId, key))) return false;
	const { where, bound } = keyWhere(def, memberId, key);
	if (def.activeColumn) {
		const sets = [`${q(def.activeColumn)} = 0`];
		if (def.audit.deleteUser) {
			sets.push(`${q(def.audit.deleteUser)} = @actor`);
			bound.actor = actor;
		}
		if (def.audit.deleteDate) sets.push(`${q(def.audit.deleteDate)} = GETDATE()`);
		await queryWith(`UPDATE dbo.${q(def.table)} SET ${sets.join(', ')} ${where}`, bound);
		return true;
	}
	// No foreign keys in the old database, so check the referencing tables by hand.
	if (def.usedBy?.length) {
		const counts = await queryWith<Record<string, number>>(
			`SELECT ${def.usedBy
				.map(
					(u, i) =>
						`(SELECT COUNT(*) FROM dbo.${q(u.table)} WHERE ${q(u.column)} = @key${
							u.global || !def.memberColumn ? '' : ' AND [MemberID] = @memberId'
						}) AS [u${i}]`
				)
				.join(', ')}`,
			{ key: bound.key, memberId }
		);
		const used = def.usedBy
			.map((u, i) => ({ label: u.label, n: Number(counts[0]?.[`u${i}`] ?? 0) }))
			.filter((u) => u.n > 0);
		if (used.length) {
			throw new MasterError(
				`${def.key.label} "${key}" masih dipakai ${used.map((u) => `${u.n.toLocaleString('id-ID')} ${u.label}`).join(', ')}, jadi tidak bisa dihapus.`
			);
		}
	}
	try {
		await queryWith(`DELETE FROM dbo.${q(def.table)} ${where}`, bound);
	} catch (err) {
		// 547 = a foreign key still points here.
		if ((err as { number?: number }).number === 547) {
			throw new MasterError('Data ini masih dipakai di tempat lain, jadi tidak bisa dihapus.');
		}
		throw err;
	}
	return true;
}
