import crypto from 'node:crypto';
import { queryWith, sql } from '$lib/server/db';

/**
 * Login sessions, stored in `dbo.App_UserSession`.
 *
 * Replaces the previous in-process `Map`, which meant every IIS worker restart or app-pool
 * recycle silently logged everyone out. Rows are keyed by the UUID that goes in the cookie,
 * and `App_UserSession.UserID` cascades on user delete, so removing a user takes their
 * sessions with it.
 */

const SHORT_SESSION_DAYS = 1;
const REMEMBER_SESSION_DAYS = 30;

function expiryFor(remember: boolean): Date {
	const days = remember ? REMEMBER_SESSION_DAYS : SHORT_SESSION_DAYS;
	return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

export async function createSession(userId: string, remember: boolean): Promise<string> {
	const sessionId = crypto.randomUUID();
	await queryWith(
		`INSERT INTO dbo.App_UserSession (SessionID, UserID, Created, ExpiresAt)
		 VALUES (@sessionId, @userId, GETDATE(), @expiresAt)`,
		{ sessionId, userId: Number(userId), expiresAt: expiryFor(remember) }
	);
	return sessionId;
}

/**
 * Resolves a session id to its user id, or undefined when the session is unknown or expired.
 * Expired rows are left for `purgeExpiredSessions()` rather than deleted here, so the hot
 * per-request path stays a single read.
 */
export async function getSessionUserId(sessionId: string): Promise<string | undefined> {
	if (!isUuid(sessionId)) return undefined;

	const rows = await queryWith<{ UserID: number }>(
		`SELECT UserID FROM dbo.App_UserSession
		 WHERE SessionID = @sessionId AND (ExpiresAt IS NULL OR ExpiresAt > GETDATE())`,
		{ sessionId }
	);
	return rows[0] ? String(rows[0].UserID) : undefined;
}

export async function deleteSession(sessionId: string): Promise<void> {
	if (!isUuid(sessionId)) return;
	await queryWith(`DELETE FROM dbo.App_UserSession WHERE SessionID = @sessionId`, { sessionId });
}

/** Drops every session of one user — used when deactivating or deleting an account. */
export async function deleteSessionsForUser(userId: string): Promise<void> {
	await queryWith(`DELETE FROM dbo.App_UserSession WHERE UserID = @userId`, {
		userId: Number(userId)
	});
}

export async function purgeExpiredSessions(): Promise<void> {
	await queryWith(
		`DELETE FROM dbo.App_UserSession WHERE ExpiresAt IS NOT NULL AND ExpiresAt <= GETDATE()`,
		{}
	);
}

/**
 * `SessionID` is a `uniqueidentifier`; handing SQL Server a malformed string raises a
 * conversion error rather than simply not matching. Cookies are attacker-controlled, so
 * anything that isn't a UUID is rejected before it reaches the database.
 */
function isUuid(value: string): boolean {
	return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export { sql };
