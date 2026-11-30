import type { ParamMatcher } from '@sveltejs/kit';

/** Rekap SO's two read-only lists: SO of processed rekapan, and those cancelled since. */
export const match = ((param: string): param is 'diproses' | 'batal' => param === 'diproses' || param === 'batal') satisfies ParamMatcher;
