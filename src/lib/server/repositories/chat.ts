import { queryWith } from '$lib/server/db';
import { wibToIso } from '$lib/server/wib-time';
import type { ChatMessage, DirectMessage } from '$lib/types';

/**
 * Chat storage — room messages, DMs, and per-conversation read state, backed by SQL Server
 * so they survive an app-pool recycle or redeploy. Presence and the SSE connections
 * themselves stay in `chat-hub.ts`'s in-memory `subscribers` array on purpose: "who is
 * online right now" isn't something a restart should be expected to remember, only the
 * message history is.
 *
 * Sender name/avatar are stored on each row rather than joined live from `App_User`, so an
 * old message keeps the name/avatar it was sent with even after the sender later changes
 * either — matching what the in-memory version already did.
 */

const MAX_HISTORY = 200;
const MAX_DM_HISTORY = 500;

type SenderInfo = { id: string; name: string; avatarColor: string; avatarUrl?: string };

interface MessageRow {
	MessageID: number;
	UserID: number;
	UserName: string;
	AvatarColor: string | null;
	AvatarUrl: string | null;
	Message: string;
	Created: Date;
}

function rowToChatMessage(row: MessageRow): ChatMessage {
	return {
		id: String(row.MessageID),
		userId: String(row.UserID),
		userName: row.UserName,
		avatarColor: row.AvatarColor ?? '#6366f1',
		avatarUrl: row.AvatarUrl ?? undefined,
		message: row.Message,
		createdAt: wibToIso(row.Created)
	};
}

export async function getRecentMessages(): Promise<ChatMessage[]> {
	const rows = await queryWith<MessageRow>(
		`SELECT TOP (@limit) MessageID, UserID, UserName, AvatarColor, AvatarUrl, Message, Created
		 FROM dbo.App_ChatMessage ORDER BY MessageID DESC`,
		{ limit: MAX_HISTORY }
	);
	// Fetched newest-first to let TOP do the limiting; the UI wants oldest-first.
	return rows.reverse().map(rowToChatMessage);
}

export async function insertMessage(user: SenderInfo, text: string): Promise<ChatMessage> {
	const rows = await queryWith<{ MessageID: number; Created: Date }>(
		`INSERT INTO dbo.App_ChatMessage (UserID, UserName, AvatarColor, AvatarUrl, Message)
		 OUTPUT INSERTED.MessageID, INSERTED.Created
		 VALUES (@userId, @userName, @avatarColor, @avatarUrl, @message)`,
		{
			userId: Number(user.id),
			userName: user.name,
			avatarColor: user.avatarColor,
			avatarUrl: user.avatarUrl ?? null,
			message: text
		}
	);
	const row = rows[0];
	return {
		id: String(row.MessageID),
		userId: user.id,
		userName: user.name,
		avatarColor: user.avatarColor,
		avatarUrl: user.avatarUrl,
		message: text,
		createdAt: wibToIso(row.Created)
	};
}

interface DirectMessageRow {
	DMID: number;
	FromUserID: number;
	ToUserID: number;
	FromName: string;
	FromAvatarColor: string | null;
	FromAvatarUrl: string | null;
	Message: string;
	Created: Date;
	DeliveredAt: Date | null;
	ReadAt: Date | null;
}

function rowToDirectMessage(row: DirectMessageRow): DirectMessage {
	return {
		id: String(row.DMID),
		fromUserId: String(row.FromUserID),
		toUserId: String(row.ToUserID),
		fromName: row.FromName,
		fromAvatarColor: row.FromAvatarColor ?? '#6366f1',
		fromAvatarUrl: row.FromAvatarUrl ?? undefined,
		message: row.Message,
		createdAt: wibToIso(row.Created),
		deliveredAt: row.DeliveredAt ? wibToIso(row.DeliveredAt) : undefined,
		readAt: row.ReadAt ? wibToIso(row.ReadAt) : undefined
	};
}

export async function getDirectMessages(userIdA: string, userIdB: string): Promise<DirectMessage[]> {
	const rows = await queryWith<DirectMessageRow>(
		`SELECT TOP (@limit) dm.DMID, dm.FromUserID, dm.ToUserID, dm.FromName, dm.FromAvatarColor,
		        dm.FromAvatarUrl, dm.Message, dm.Created, dm.DeliveredAt,
		        CASE WHEN r.LastReadAt >= dm.Created THEN r.LastReadAt END AS ReadAt
		 FROM dbo.App_ChatDirectMessage dm
		 LEFT JOIN dbo.App_ChatRead r
		   ON r.UserID = dm.ToUserID AND r.ConversationKey = CONVERT(varchar(20), dm.FromUserID)
		 WHERE (dm.FromUserID = @a AND dm.ToUserID = @b) OR (dm.FromUserID = @b AND dm.ToUserID = @a)
		 ORDER BY dm.DMID DESC`,
		{ a: Number(userIdA), b: Number(userIdB), limit: MAX_DM_HISTORY }
	);
	return rows.reverse().map(rowToDirectMessage);
}

export async function insertDirectMessage(
	from: SenderInfo,
	toUserId: string,
	text: string
): Promise<DirectMessage> {
	const rows = await queryWith<{ DMID: number; Created: Date }>(
		`INSERT INTO dbo.App_ChatDirectMessage
		     (FromUserID, ToUserID, FromName, FromAvatarColor, FromAvatarUrl, Message)
		 OUTPUT INSERTED.DMID, INSERTED.Created
		 VALUES (@fromId, @toId, @fromName, @avatarColor, @avatarUrl, @message)`,
		{
			fromId: Number(from.id),
			toId: Number(toUserId),
			fromName: from.name,
			avatarColor: from.avatarColor,
			avatarUrl: from.avatarUrl ?? null,
			message: text
		}
	);
	const row = rows[0];
	return {
		id: String(row.DMID),
		fromUserId: from.id,
		toUserId,
		fromName: from.name,
		fromAvatarColor: from.avatarColor,
		fromAvatarUrl: from.avatarUrl,
		message: text,
		createdAt: wibToIso(row.Created)
	};
}

/**
 * Marks every private message to `userId` that hasn't reached them yet as delivered, now.
 * Returns what changed, for telling the senders.
 */
export async function markDelivered(userId: string, dmId?: string): Promise<{ id: string; fromUserId: string; deliveredAt: string }[]> {
	const rows = await queryWith<{ DMID: number; FromUserID: number; DeliveredAt: Date }>(
		`UPDATE dbo.App_ChatDirectMessage SET DeliveredAt = GETDATE()
		 OUTPUT INSERTED.DMID, INSERTED.FromUserID, INSERTED.DeliveredAt
		 WHERE ToUserID = @userId AND DeliveredAt IS NULL AND (@dmId IS NULL OR DMID = @dmId)`,
		{ userId: Number(userId), dmId: dmId ? Number(dmId) : null }
	);
	return rows.map((r) => ({ id: String(r.DMID), fromUserId: String(r.FromUserID), deliveredAt: wibToIso(r.DeliveredAt) }));
}

/** `conversationKey` is `'room'` or the other user's id as a string. */
export async function markConversationRead(userId: string, conversationKey: string): Promise<string> {
	const rows = await queryWith<{ LastReadAt: Date }>(
		`MERGE dbo.App_ChatRead AS target
		 USING (SELECT @userId AS UserID, @key AS ConversationKey) AS src
		   ON target.UserID = src.UserID AND target.ConversationKey = src.ConversationKey
		 WHEN MATCHED THEN UPDATE SET LastReadAt = GETDATE()
		 WHEN NOT MATCHED THEN
		   INSERT (UserID, ConversationKey, LastReadAt) VALUES (src.UserID, src.ConversationKey, GETDATE())
		 OUTPUT INSERTED.LastReadAt;`,
		{ userId: Number(userId), key: conversationKey }
	);
	return wibToIso(rows[0].LastReadAt);
}

export async function getUnreadSummary(
	userId: string
): Promise<{ room: number; dm: Record<string, number> }> {
	const id = Number(userId);

	const [roomRows, dmRows] = await Promise.all([
		queryWith<{ Cnt: number }>(
			`SELECT COUNT(*) AS Cnt
			 FROM dbo.App_ChatMessage m
			 LEFT JOIN dbo.App_ChatRead r ON r.UserID = @userId AND r.ConversationKey = 'room'
			 WHERE m.UserID <> @userId AND (r.LastReadAt IS NULL OR m.Created > r.LastReadAt)`,
			{ userId: id }
		),
		queryWith<{ FromUserID: number; Cnt: number }>(
			`SELECT dm.FromUserID, COUNT(*) AS Cnt
			 FROM dbo.App_ChatDirectMessage dm
			 LEFT JOIN dbo.App_ChatRead r
			   ON r.UserID = @userId AND r.ConversationKey = CONVERT(varchar(20), dm.FromUserID)
			 WHERE dm.ToUserID = @userId AND (r.LastReadAt IS NULL OR dm.Created > r.LastReadAt)
			 GROUP BY dm.FromUserID`,
			{ userId: id }
		)
	]);

	const dm: Record<string, number> = {};
	for (const row of dmRows) dm[String(row.FromUserID)] = row.Cnt;

	return { room: roomRows[0]?.Cnt ?? 0, dm };
}
