import { queryWith } from '$lib/server/db';
import { wibToIso } from '$lib/server/wib-time';
import type { ChatAttachment, ChatMessage, DirectMessage } from '$lib/types';
import type { SavedChatFile } from '$lib/server/chat-files';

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

/** The attachment columns every message query joins in from App_ChatFile `f`. */
const FILE_COLUMNS = 'f.FileID, f.FileName, f.ContentType, f.Size';

interface FileColumns {
	FileID: number | null;
	FileName: string | null;
	ContentType: string | null;
	Size: number | null;
}

function rowToAttachment(row: FileColumns): ChatAttachment | undefined {
	if (row.FileID == null) return undefined;
	return { id: String(row.FileID), name: row.FileName ?? 'file', contentType: row.ContentType ?? 'application/octet-stream', size: row.Size ?? 0 };
}

/** Records a file already written to disk; `toUserId` null for one sent in the room. */
export async function insertChatFile(uploaderId: string, toUserId: string | null, file: SavedChatFile): Promise<ChatAttachment> {
	const rows = await queryWith<{ FileID: number }>(
		`INSERT INTO dbo.App_ChatFile (UploaderID, ToUserID, FileName, ContentType, Size, PathFile)
		 OUTPUT INSERTED.FileID
		 VALUES (@uploaderId, @toUserId, @fileName, @contentType, @size, @pathFile)`,
		{
			uploaderId: Number(uploaderId),
			toUserId: toUserId ? Number(toUserId) : null,
			fileName: file.fileName,
			contentType: file.contentType,
			size: file.size,
			pathFile: file.pathFile
		}
	);
	return { id: String(rows[0].FileID), name: file.fileName, contentType: file.contentType, size: file.size };
}

export interface ChatFileRecord {
	uploaderId: string;
	toUserId: string | null;
	fileName: string;
	contentType: string;
	pathFile: string;
}

export async function getChatFile(fileId: number): Promise<ChatFileRecord | null> {
	const rows = await queryWith<{ UploaderID: number; ToUserID: number | null; FileName: string; ContentType: string; PathFile: string }>(
		`SELECT UploaderID, ToUserID, FileName, ContentType, PathFile FROM dbo.App_ChatFile WHERE FileID = @fileId`,
		{ fileId }
	);
	const row = rows[0];
	if (!row) return null;
	return {
		uploaderId: String(row.UploaderID),
		toUserId: row.ToUserID == null ? null : String(row.ToUserID),
		fileName: row.FileName,
		contentType: row.ContentType,
		pathFile: row.PathFile
	};
}

interface MessageRow extends FileColumns {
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
		createdAt: wibToIso(row.Created),
		attachment: rowToAttachment(row)
	};
}

export async function getRecentMessages(): Promise<ChatMessage[]> {
	const rows = await queryWith<MessageRow>(
		`SELECT TOP (@limit) m.MessageID, m.UserID, m.UserName, m.AvatarColor, m.AvatarUrl, m.Message, m.Created, ${FILE_COLUMNS}
		 FROM dbo.App_ChatMessage m
		 LEFT JOIN dbo.App_ChatFile f ON f.FileID = m.FileID
		 ORDER BY m.MessageID DESC`,
		{ limit: MAX_HISTORY }
	);
	// Fetched newest-first to let TOP do the limiting; the UI wants oldest-first.
	return rows.reverse().map(rowToChatMessage);
}

export async function insertMessage(user: SenderInfo, text: string, attachment?: ChatAttachment): Promise<ChatMessage> {
	const rows = await queryWith<{ MessageID: number; Created: Date }>(
		`INSERT INTO dbo.App_ChatMessage (UserID, UserName, AvatarColor, AvatarUrl, Message, FileID)
		 OUTPUT INSERTED.MessageID, INSERTED.Created
		 VALUES (@userId, @userName, @avatarColor, @avatarUrl, @message, @fileId)`,
		{
			fileId: attachment ? Number(attachment.id) : null,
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
		createdAt: wibToIso(row.Created),
		attachment
	};
}

interface DirectMessageRow extends FileColumns {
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
		attachment: rowToAttachment(row),
		deliveredAt: row.DeliveredAt ? wibToIso(row.DeliveredAt) : undefined,
		readAt: row.ReadAt ? wibToIso(row.ReadAt) : undefined
	};
}

export async function getDirectMessages(userIdA: string, userIdB: string): Promise<DirectMessage[]> {
	const rows = await queryWith<DirectMessageRow>(
		`SELECT TOP (@limit) dm.DMID, dm.FromUserID, dm.ToUserID, dm.FromName, dm.FromAvatarColor,
		        dm.FromAvatarUrl, dm.Message, dm.Created, dm.DeliveredAt,
		        CASE WHEN r.LastReadAt >= dm.Created THEN r.LastReadAt END AS ReadAt, ${FILE_COLUMNS}
		 FROM dbo.App_ChatDirectMessage dm
		 LEFT JOIN dbo.App_ChatFile f ON f.FileID = dm.FileID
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
	text: string,
	attachment?: ChatAttachment
): Promise<DirectMessage> {
	const rows = await queryWith<{ DMID: number; Created: Date }>(
		`INSERT INTO dbo.App_ChatDirectMessage
		     (FromUserID, ToUserID, FromName, FromAvatarColor, FromAvatarUrl, Message, FileID)
		 OUTPUT INSERTED.DMID, INSERTED.Created
		 VALUES (@fromId, @toId, @fromName, @avatarColor, @avatarUrl, @message, @fileId)`,
		{
			fileId: attachment ? Number(attachment.id) : null,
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
		createdAt: wibToIso(row.Created),
		attachment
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
