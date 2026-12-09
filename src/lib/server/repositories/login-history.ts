import { queryWith } from '$lib/server/db';
import { wibToIso } from '$lib/server/wib-time';

/**
 * A short per-user audit trail of successful logins, kept separate from `App_UserSession`.
 *
 * Sessions now enforce one device at a time and delete the previous session the instant a
 * new login happens, so by the time someone checks "who logged in while I was away" the
 * evidence in the session table is already gone — overwritten by their own login just now.
 * This table exists so that evidence survives.
 */

const MAX_ENTRIES_PER_USER = 10;

export interface LoginHistoryEntry {
	loginAt: string;
	ipAddress: string | null;
	userAgent: string | null;
}

export async function recordLogin(
	userId: string,
	ip: string | null,
	userAgent: string | null
): Promise<void> {
	const id = Number(userId);
	await queryWith(
		`INSERT INTO dbo.App_LoginHistory (UserID, IPAddress, UserAgent) VALUES (@userId, @ip, @userAgent)`,
		{ userId: id, ip, userAgent }
	);

	// This is a skimmable audit trail, not a permanent log — trim anything past the most
	// recent MAX_ENTRIES_PER_USER rather than let it grow forever.
	await queryWith(
		`DELETE FROM dbo.App_LoginHistory WHERE UserID = @userId AND LoginID NOT IN (
		   SELECT TOP (@keep) LoginID FROM dbo.App_LoginHistory
		   WHERE UserID = @userId ORDER BY LoginAt DESC
		 )`,
		{ userId: id, keep: MAX_ENTRIES_PER_USER }
	);
}

export async function getLoginHistory(
	userId: string,
	limit = MAX_ENTRIES_PER_USER
): Promise<LoginHistoryEntry[]> {
	const rows = await queryWith<{
		LoginAt: Date;
		IPAddress: string | null;
		UserAgent: string | null;
	}>(
		`SELECT TOP (@limit) LoginAt, IPAddress, UserAgent FROM dbo.App_LoginHistory
		 WHERE UserID = @userId ORDER BY LoginAt DESC`,
		{ userId: Number(userId), limit }
	);

	return rows.map((r) => ({
		loginAt: wibToIso(r.LoginAt),
		ipAddress: r.IPAddress,
		userAgent: r.UserAgent
	}));
}
