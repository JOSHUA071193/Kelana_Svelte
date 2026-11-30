export interface ChatMessage {
	id: string;
	userId: string;
	userName: string;
	avatarColor: string;
	avatarUrl?: string;
	message: string;
	createdAt: string;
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
}

/** One entry in the chat sidebar's "who can I message" list — every user, not just online ones. */
export interface ChatContact {
	id: string;
	name: string;
	avatarColor: string;
	avatarUrl?: string;
	divisionName?: string;
}
