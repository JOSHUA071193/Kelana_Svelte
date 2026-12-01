/**
 * Daftar Perkiraan — `dbo.mAccount` where AccountTipe = 'GL' (COT Master3: mPerkiraan0 / mPerkiraan1).
 * Key: AccountID (identity); Kode Perkiraan (AccountNo) is unique per member.
 */
export type Option = { value: string; label: string };

export interface Perkiraan {
	/** AccountID. */
	id: string;
	accountNo: string;
	accountName: string;
	/** "Perkiraan Posting ?" */
	tipePosted: boolean;
	/** Kept exactly as stored: some master values start with a space. */
	tipeAccount: string;
	/** City, labelled "No.Seri" (4 characters, KAS/BANK posting accounts). */
	noSeri: string;
	aktif: boolean;
	currId: string;
}

export interface PerkiraanLookups {
	tipeAccount: Option[];
	currency: Option[];
}

/** The old form shows No.Seri only for a KAS or BANK posting account. */
export const needsNoSeri = (tipeAccount: string, tipePosted: boolean) => tipePosted && ['KAS', 'BANK'].includes(tipeAccount.trim());
