import { queryWith } from '$lib/server/db';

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
