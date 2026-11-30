/** The user's Member (dbo.mMember), shown on top of master pages like the old app. */
export interface MemberInfo {
	memberId: number;
	name: string;
	address: string;
	aktif: boolean;
	/** yyyy-mm-dd, or '' */
	jointDate: string;
}
