import { deserialize } from '$app/forms';

/**
 * Autosave for the editable rows of the product tabs (Control Produk, Special Price): an edit is
 * saved shortly after typing stops, when the user leaves the cell, or at once for a switch or a
 * completed date — instead of waiting for a save button on every row.
 *
 * Each row remembers the values last confirmed by the server. A save only goes out when the row
 * actually differs from them, one at a time per row: an edit made while that row is still saving
 * is sent straight after, so the last value always wins. A failed save keeps the user's value on
 * screen, marks the row, and can be retried; Esc puts a cell back to its saved value.
 */

export type RowSaveStatus = 'saving' | 'saved' | 'error';

export type SaveResult = { ok: true } | { ok: false; message: string; field?: string };

export interface RowAutosaveOptions<T extends { id: string }> {
	/** The editable fields — the only ones compared and restored. */
	fields: (keyof T & string)[];
	/** Checked before sending; a problem stops the save and is reported like a server error. */
	validate?: (row: T) => { message: string; field: string } | null;
	save: (row: T) => Promise<SaveResult>;
	onError: (row: T, message: string, field?: string) => void;
	/** After a successful save, with the fields that changed — e.g. to refresh what depends on them. */
	onSaved?: (row: T, changed: (keyof T & string)[]) => void;
}

/** Posts a form action from script and reads its result the way `use:enhance` would. */
export async function postAction(action: string, data: Record<string, string>): Promise<SaveResult> {
	const body = new FormData();
	for (const [key, value] of Object.entries(data)) body.set(key, value);
	try {
		const res = await fetch(action, {
			method: 'POST',
			body,
			headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
		});
		const result = deserialize(await res.text());
		if (result.type === 'success' || result.type === 'redirect') return { ok: true };
		if (result.type === 'failure') {
			const d = (result.data ?? {}) as { error?: unknown; field?: unknown };
			return {
				ok: false,
				message: typeof d.error === 'string' ? d.error : 'Gagal menyimpan.',
				field: typeof d.field === 'string' ? d.field : undefined
			};
		}
		return { ok: false, message: 'Gagal menyimpan.' };
	} catch {
		return { ok: false, message: 'Gagal menyimpan — periksa koneksi.' };
	}
}

export function createRowAutosave<T extends { id: string }>(options: RowAutosaveOptions<T>) {
	const saved = new Map<string, Record<string, unknown>>();
	const inFlight = new Set<string>();
	const again = new Set<string>();
	const timers = new Map<string, ReturnType<typeof setTimeout>>();
	let status = $state<Record<string, RowSaveStatus>>({});
	let errors = $state<Record<string, string>>({});

	const pick = (row: T) => Object.fromEntries(options.fields.map((f) => [f, row[f]]));
	const same = (a: Record<string, unknown>, b: Record<string, unknown>) =>
		options.fields.every((f) => String(a[f] ?? '') === String(b[f] ?? ''));

	function setStatus(id: string, value: RowSaveStatus | null) {
		const next = { ...status };
		if (value) next[id] = value;
		else delete next[id];
		status = next;
	}

	const pending = new Map<string, ReturnType<typeof setTimeout>>();

	/**
	 * Saves the row if it differs from what the server last confirmed. `quiet` is for saves made
	 * while the user is still typing: a value that doesn't validate yet ("", or an end date not
	 * yet past the start) is simply not sent — the problem is reported once they leave the cell.
	 */
	async function commit(row: T, opts: { quiet?: boolean } = {}): Promise<void> {
		if (!opts.quiet) {
			clearTimeout(pending.get(row.id));
			pending.delete(row.id);
		}
		const base = saved.get(row.id);
		if (base && same(base, pick(row))) {
			if (status[row.id] === 'error') setStatus(row.id, null);
			return;
		}
		if (inFlight.has(row.id)) {
			again.add(row.id);
			return;
		}

		const invalid = options.validate?.(row);
		if (invalid && opts.quiet) return;
		if (invalid) {
			errors = { ...errors, [row.id]: invalid.message };
			setStatus(row.id, 'error');
			options.onError(row, invalid.message, invalid.field);
			return;
		}

		const sending = pick(row);
		inFlight.add(row.id);
		setStatus(row.id, 'saving');
		const result = await options.save(row);
		inFlight.delete(row.id);

		if (result.ok) {
			const changed = options.fields.filter((f) => String(base?.[f] ?? '') !== String(sending[f] ?? ''));
			saved.set(row.id, sending);
			options.onSaved?.(row, changed);
			const { [row.id]: _cleared, ...rest } = errors;
			errors = rest;
			setStatus(row.id, 'saved');
			clearTimeout(timers.get(row.id));
			timers.set(
				row.id,
				setTimeout(() => {
					if (status[row.id] === 'saved') setStatus(row.id, null);
				}, 1800)
			);
		} else {
			errors = { ...errors, [row.id]: result.message };
			setStatus(row.id, 'error');
			options.onError(row, result.message, result.field);
		}

		if (again.delete(row.id)) await commit(row);
	}

	return {
		status: (id: string): RowSaveStatus | undefined => status[id],
		error: (id: string): string | undefined => errors[id],

		/** Takes the server's values as the saved state — call whenever the list (re)loads. */
		track(rows: T[]) {
			for (const row of rows) {
				if (!inFlight.has(row.id)) saved.set(row.id, pick(row));
			}
		},

		commit,

		/**
		 * A quiet save shortly after typing stops, so an edit is kept without leaving the cell.
		 * Leaving the cell (a normal `commit`) cancels it and saves at once.
		 */
		schedule(row: T, delay = 700) {
			clearTimeout(pending.get(row.id));
			pending.set(
				row.id,
				setTimeout(() => {
					pending.delete(row.id);
					void commit(row, { quiet: true });
				}, delay)
			);
		},

		/** Puts one field — or the whole row — back to its last saved value. */
		revert(row: T, field?: keyof T & string) {
			const base = saved.get(row.id);
			if (!base) return;
			for (const f of field ? [field] : options.fields) (row as Record<string, unknown>)[f] = base[f];
			if (!field || same(base, pick(row))) {
				const { [row.id]: _cleared, ...rest } = errors;
				errors = rest;
				if (status[row.id] === 'error') setStatus(row.id, null);
			}
		},

		/** True while any row is saving — for a "Menyimpan..." hint. */
		get busy() {
			return Object.values(status).includes('saving');
		}
	};
}

/**
 * Spreadsheet-style movement between the editable cells of a grid: Enter or ↓ goes to the same
 * column one row down, Shift+Enter or ↑ one row up. Cells opt in with `data-nav-col="<field>"`.
 * Leaving the cell is what triggers its `change` event, so moving on is also what saves.
 */
export function moveToCell(e: KeyboardEvent): boolean {
	const input = e.currentTarget as HTMLElement;
	const col = input.dataset.navCol;
	if (!col) return false;
	const down = e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey);
	const up = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey);
	if (!down && !up) return false;
	e.preventDefault();
	let tr = input.closest('tr');
	const selector = `[data-nav-col="${CSS.escape(col)}"]`;
	while (tr) {
		tr = (down ? tr.nextElementSibling : tr.previousElementSibling) as HTMLTableRowElement | null;
		const target = tr?.querySelector<HTMLInputElement>(selector);
		if (target) {
			target.focus();
			target.select?.();
			return true;
		}
	}
	// No row further on: still leave the cell so the edit is committed.
	input.blur();
	return true;
}
