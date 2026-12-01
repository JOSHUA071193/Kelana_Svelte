import { error, fail, type Actions, type ServerLoadEvent } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { countUnsynced, listLedgerAccounts, syncLedger, type LedgerAccount, type LedgerTipe } from '$lib/server/repositories/ledger-account';
import type { MemberInfo } from '$lib/types/member';
import type { PaginatedResult } from '$lib/types';

export interface LedgerPageData {
	tipe: LedgerTipe;
	memberId: number;
	member: MemberInfo | null;
	result: PaginatedResult<LedgerAccount>;
	unsynced: number;
}

/** AR › Daftar Customer and AP › Daftar Supplier: a read-only list plus "Sinchronisasi Data". */
export function ledgerRoute(tipe: LedgerTipe): { load: (event: ServerLoadEvent) => Promise<LedgerPageData>; actions: Actions } {
	const load = async ({ url, locals }: ServerLoadEvent): Promise<LedgerPageData> => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const [member, result, unsynced] = await Promise.all([
			getMemberInfo(memberId),
			listLedgerAccounts(tipe, memberId, parseTableParams(url, '', 20)),
			countUnsynced(tipe, memberId)
		]);
		return { tipe, memberId, member, result, unsynced };
	};

	const actions: Actions = {
		/** "Sinchronisasi Data" — sp_check_mCustomer / sp_check_mSupplier for the user's member. */
		sync: async ({ locals }) => {
			if (!locals.user) error(401);
			const memberId = await getMemberId(locals.user.username);
			if (!memberId) return fail(400, { error: 'Akun Anda belum terhubung ke Member.' });
			try {
				return { success: true, ...(await syncLedger(tipe, memberId)) };
			} catch (err) {
				console.error(`[ledger ${tipe} sync]`, err);
				return fail(500, { error: 'Sinkronisasi gagal.' });
			}
		}
	};

	return { load, actions };
}
