import { error, json, type RequestHandler, type ServerLoadEvent } from '@sveltejs/kit';
import { parseExportParams, parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { listGudangBj, listStokAkhir } from '$lib/server/repositories/report-sales';
import type { MemberInfo } from '$lib/types/member';
import type { PaginatedResult } from '$lib/types';
import type { GudangBj, StokAkhirRow } from '$lib/types/report-sales';

/**
 * Stok Akhir Barang (COT ReportINV2_StokAkhir_BJ1). The old Sales, Purchase and Inventory menus
 * open the same page, so each route only re-exports this. `?gudang=` picks the warehouse, the
 * first in the list by default (the old autoSelectFirstRow).
 */
export interface StokAkhirPageData {
	memberId: number;
	member: MemberInfo | null;
	gudang: GudangBj[];
	gudangId: string;
	result: PaginatedResult<StokAkhirRow> & { totals: { qtyAkhir: number } };
}

const empty = { rows: [], total: 0, page: 1, pageSize: 20, totalPages: 1, totals: { qtyAkhir: 0 } };

function pickGudang(url: URL, gudang: GudangBj[]): string {
	const asked = url.searchParams.get('gudang') ?? '';
	return gudang.some((g) => g.gudangId === asked) ? asked : (gudang[0]?.gudangId ?? '');
}

export async function stokAkhirLoad({ url, locals }: ServerLoadEvent): Promise<StokAkhirPageData> {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const [member, gudang] = await Promise.all([getMemberInfo(memberId), listGudangBj(memberId)]);
	const gudangId = pickGudang(url, gudang);
	const result = gudangId ? await listStokAkhir(memberId, gudangId, parseTableParams(url, '', 20)) : empty;
	return { memberId, member, gudang, gudangId, result };
}

/** Every row of the picked warehouse under the grid's search, filters and sort, for Export. */
export const stokAkhirExport: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const gudangId = pickGudang(url, await listGudangBj(memberId));
	return json(gudangId ? (await listStokAkhir(memberId, gudangId, parseExportParams(url))).rows : []);
};
