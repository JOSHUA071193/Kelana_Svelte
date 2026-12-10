/** A file or photo sent with a chat message, downloaded from `/api/chat/file/<id>`. */
export interface ChatAttachment {
	id: string;
	name: string;
	contentType: string;
	size: number;
}

export interface ChatMessage {
	id: string;
	userId: string;
	userName: string;
	avatarColor: string;
	avatarUrl?: string;
	message: string;
	createdAt: string;
	attachment?: ChatAttachment;
}

export interface OnlineUser {
	id: string;
	name: string;
	avatarColor: string;
	avatarUrl?: string;
	divisionName?: string;
}

/** A private 1-on-1 message between two users. Persists regardless of either user's online status. */
export interface DirectMessage {
	id: string;
	fromUserId: string;
	toUserId: string;
	fromName: string;
	fromAvatarColor: string;
	fromAvatarUrl?: string;
	message: string;
	createdAt: string;
	attachment?: ChatAttachment;
	/** When it reached the recipient's app — WhatsApp's second tick. */
	deliveredAt?: string;
	/** When the recipient opened the conversation after it arrived — the blue ticks. */
	readAt?: string;
}

/** Status change of DMs a user sent: `delivered` lists message ids, `read` covers every message to `by` up to `at`. */
export type DmReceipt = { kind: 'delivered'; ids: string[]; at: string } | { kind: 'read'; by: string; at: string };

/** One entry in the chat sidebar's "who can I message" list — every user, not just online ones. */
export interface ChatContact {
	id: string;
	name: string;
	avatarColor: string;
	avatarUrl?: string;
	divisionName?: string;
}
