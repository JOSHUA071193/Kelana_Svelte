/**
 * Mobile App › Setup User (COT Mobile01: mMobile_UserSetup, dialog_UserMobile). The accounts of
 * the mobile app (tbset_user, one list for every member). "Buat Account" makes one through
 * SP_CreateUserMobile, which sets the mobile app's starting password; Edit switches it on or off
 * and links it to a salesman (Sales, Manager-Sales) or a teknisi (Teknisi).
 */

export const USER_TYPES = ['Manager-Sales', 'Sales', 'Teknisi'] as const;
export type MobileUserType = (typeof USER_TYPES)[number];

export const isUserType = (v: string): v is MobileUserType => (USER_TYPES as readonly string[]).includes(v);

/** Which link a type carries: a salesman (required for Sales) or a teknisi. */
export const linkOf = (t: string): 'salesman' | 'teknisi' | null => (t === 'Teknisi' ? 'teknisi' : t === 'Sales' || t === 'Manager-Sales' ? 'salesman' : null);

export interface MobileUser {
	id: string;
	username: string;
	registered: boolean;
	userType: string;
	salesmanId: string;
	namaSalesman: string;
	teknisiId: string;
	namaTeknisi: string;
	userinput: string;
	/** 'yyyy-MM-dd HH:mm' or ''. */
	dateinput: string;
	useredit: string;
	dateedit: string;
	deactivatedBy: string;
	deactivatedAt: string;
	pwdUpdateAt: string;
	pwdUpdateBy: string;
	lastLoginAt: string;
	lastLoginDevice: string;
}

export interface MobileLinkOption {
	id: string;
	nama: string;
}
