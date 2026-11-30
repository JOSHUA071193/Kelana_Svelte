import type { EntityStatus } from './common';

/**
 * Master Channel: a sales channel (Paskomnas Online, Blibli, Cari Sayur …), a `dbo.mTabelSetup` row
 * with `JenisDokumen = 'CHANNEL'`. Customers and Sales Orders point at it; it decides the price type,
 * how the channel pays, which Surat Jalan form it prints and which GL account it posts to.
 */
export interface Channel {
	id: string;
	/** `NamaAlias` — the readable name ("Blibli"); not unique. */
	name: string;
	/** `Keterangan` — "Alamat Channel": the channel's website or a plain label; unique. */
	address: string;
	/** `LinkParentID` — the Tipe Harga its customers are priced by; '' when none. */
	priceTypeId: string;
	priceTypeName: string;
	/** `StatusPembayaran`. */
	paymentStatus: 'LANGSUNG' | 'TEMPO';
	/** `StatusB2B`. */
	channelType: 'B2B' | 'B2C';
	/** `NamaTemplateReportSJ` — see `$lib/sj-layout`. */
	sjTemplate: string;
	/** `NamaTemplateReportFaktur`; '-' = no invoice form. */
	invoiceTemplate: string;
	/** `FlagCopyMapping` — a new customer of the channel copies its product mapping. */
	copyMapping: boolean;
	/** `LinkGLAcc` — the receivable account; '' when none. */
	glAccountId: string;
	glAccountName: string;
	status: EntityStatus;
	/** Customers whose `ChannelID` is this row. */
	customerCount: number;
	/** `UserCreated` as `YYYY-MM-DD HH:MM`, or ''. */
	createdAt: string;
	/** `UserName` — who last saved it. */
	updatedBy: string;
	updatedAt: string;
}

/** What the form writes; everything else about the row is left alone. */
export interface ChannelWrite {
	name: string;
	address: string;
	priceTypeId: string;
	paymentStatus: 'LANGSUNG' | 'TEMPO';
	channelType: 'B2B' | 'B2C';
	sjTemplate: string;
	invoiceTemplate: string;
	copyMapping: boolean;
	glAccountId: string;
	status: EntityStatus;
}
