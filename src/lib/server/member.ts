import { queryWith } from '$lib/server/db';
import type { MemberInfo } from '$lib/types/member';

export type { MemberInfo };

/**
 * The Member (company) a user works in. The old Code On Time app keeps it on the login itself,
 * `dbo.aspnet_Users.MemberID`, and every master/transaction is scoped to it (`UserLogin_Member`
 * → `filterFields="MemberID"` in 63 controllers). Users of this app log in with the same
 * UserName, so the same column decides here too. No member → 0, exactly like the old rules
 * (`if (@xMemberID is null) select @xMemberID = 0`), which simply shows nothing.
 *
 * Cached briefly: it is read on every master request and changes only when an admin moves a
 * user to another member.
 */
const TTL_MS = 60_000;
const cache = new Map<string, { memberId: number; at: number }>();

const infoCache = new Map<number, { info: MemberInfo | null; at: number }>();

/**
 * The MEMBER panel on top of every old master page (`UserLogin_Member` → `sp_retrieve_member`,
 * i.e. the user's row of dbo.mMember).
 */
export async function getMemberInfo(memberId: number): Promise<MemberInfo | null> {
	const hit = infoCache.get(memberId);
	if (hit && Date.now() - hit.at < TTL_MS) return hit.info;
	const rows = await queryWith<{ MemberName: string | null; Address: string | null; StatusAktif: boolean | null; JointDate: Date | null }>(
		`SELECT MemberName, Address, StatusAktif, JointDate FROM dbo.mMember WHERE MemberID = @memberId`,
		{ memberId }
	);
	const r = rows[0];
	const info: MemberInfo | null = r
		? {
				memberId,
				name: (r.MemberName ?? '').trim(),
				address: (r.Address ?? '').trim(),
				aktif: r.StatusAktif === true,
				jointDate: r.JointDate ? new Date(r.JointDate).toISOString().slice(0, 10) : ''
			}
		: null;
	infoCache.set(memberId, { info, at: Date.now() });
	return info;
}

export async function getMemberId(username: string): Promise<number> {
	const key = username.trim().toLowerCase();
	const hit = cache.get(key);
	if (hit && Date.now() - hit.at < TTL_MS) return hit.memberId;

	const rows = await queryWith<{ MemberID: number | null }>(
		`SELECT TOP 1 MemberID FROM dbo.aspnet_Users WHERE LoweredUserName = LOWER(@username)`,
		{ username: username.trim() }
	);
	const memberId = Number(rows[0]?.MemberID ?? 0) || 0;
	cache.set(key, { memberId, at: Date.now() });
	return memberId;
}
