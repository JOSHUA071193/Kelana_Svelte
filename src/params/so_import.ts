import type { ParamMatcher } from '@sveltejs/kit';

/** The Online tab's two imports — see `SoImportKind`. */
export const match = ((param: string): param is '1' | '2' => param === '1' || param === '2') satisfies ParamMatcher;
