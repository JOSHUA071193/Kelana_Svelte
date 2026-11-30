/**
 * Simple masters: the many Code On Time lookup tables that are all the same shape — a code, a
 * name, maybe an "aktif" flag and a dropdown, plus audit columns — each scoped to the user's
 * Member. One definition per table drives the SQL (server) and the grid + form (client).
 *
 * Only `MasterFieldMeta` / `MasterTabMeta` travel to the browser; table and column names stay
 * on the server.
 */

/** `password`: form-only input; left blank on edit, the stored value stays. */
export type MasterFieldType = 'text' | 'bool' | 'select' | 'password';

export interface MasterOption {
	value: string;
	label: string;
}

/** What the browser needs to draw one column / form input. */
export interface MasterFieldMeta {
	/** Key in the row object and the form field name. */
	name: string;
	label: string;
	type: MasterFieldType;
	length?: number;
	required?: boolean;
	uppercase?: boolean;
	options?: MasterOption[];
	/** Value a new record starts with. */
	default?: string | boolean;
	/** Shown in the grid (default true). */
	grid?: boolean;
	/** Shown in the form (default true). */
	form?: boolean;
	/** false: not in the create form — a new record gets `default` (COT's hidden createForm fields). */
	createForm?: boolean;
	/** A select whose first option is the new record's value (COT `select min(...)` defaults). */
	defaultFirst?: boolean;
	/** The record's key: editable only when creating. */
	isKey?: boolean;
	/** Key left empty on create gets a generated value (shown as a hint). */
	autoHint?: string;
}

export interface MasterTabMeta {
	id: string;
	title: string;
	fields: MasterFieldMeta[];
	/** Delete switches the record off instead of removing it. */
	softDelete: boolean;
	/** Key column has no input at all (identity). */
	identityKey: boolean;
}

export type MasterRow = Record<string, string | boolean | null> & { id: string };
