/**
 * Rekap SO: approved Sales Orders of one Tgl Kirim are gathered into named batches ("rekapan",
 * `dbo.sd_RekapanSO_Header` + `dbo.sd_RekapanSO_Detail`), and each batch is sent to production
 * as a whole (`sp_approved_proses_salesorder`). Names come from Master › Rekapan Order
 * (`mTabelSetup` 'REKAP ORDER'); each can be used once per Tgl Kirim.
 */

/** One rekapan of a Tgl Kirim (`sd_RekapanSO_Header`). */
export interface RekapBatch {
	/** `RekapanSOID1`. */
	id: string;
	/** `RekapanID` — the Rekap Order it is named after. */
	rekapId: string;
	name: string;
	/** YYYY-MM-DD. */
	deliveryDate: string;
	createdBy: string;
	/** YYYY-MM-DD HH:mm. */
	createdAt: string;
	/** `StatusProses`: sent to production; nothing in it can change after that. */
	processed: boolean;
	processedBy: string;
	processedAt: string;
	/** Its SO that are not cancelled; the totals below count only those. */
	orderCount: number;
	/** Its SO cancelled after processing (Batal Proses SO). */
	cancelledCount: number;
	/** Sum of its SO's `QtyProses × HargaJual`. */
	total: number;
	/** Sum of its SO's `QtyProses × Berat`, kg. */
	weight: number;
}

/** An approved SO as Rekap SO shows it — inside a rekapan, or still waiting for one. */
export interface RekapOrder {
	/** `UrutID1` of `sd_SO1`; an SO sits in one rekapan at most, so this is the row key too. */
	id: string;
	/** `RekapanSOID1`; '' while the SO is in no rekapan. */
	batchId: string;
	batchName: string;
	soNumber: string;
	/** `ReffBuktiID`. */
	reference: string;
	poNumber: string;
	customerName: string;
	channelName: string;
	/** `TipeTransaksi`, e.g. "1.Order Online". */
	orderType: string;
	/** `JamKirim`, "HH:MM - HH:MM". */
	deliveryTime: string;
	express: boolean;
	notes: string;
	/** Who entered / last changed the SO. */
	createdBy: string;
	updatedAt: string;
	itemCount: number;
	weight: number;
	total: number;
	/** The rekapan's `PrintBarcode`. */
	barcode: 'Sudah' | 'Belum';
	/** The rekapan's processing, for the processed and cancelled lists. */
	processedBy: string;
	processedAt: string;
	batchCreatedBy: string;
	batchCreatedAt: string;
	cancelled: boolean;
	cancelledBy: string;
	cancelledAt: string;
}

/** A Rekap Order name not yet used on the Tgl Kirim — what Rekapan Baru offers. */
export interface RekapNameOption {
	id: string;
	name: string;
}

/** One line of an SO, for its detail sheet and the printed rekapan. */
export interface RekapOrderLine {
	line: number;
	productId: string;
	productName: string;
	unit: string;
	qty: number;
	price: number;
	total: number;
}

/** What a printed rekapan holds: its SO, each with its lines, by customer. */
export interface RekapPrintOrder {
	soNumber: string;
	customerName: string;
	lines: RekapOrderLine[];
}

/** The page's date and its counts — shown above every tab. */
export interface RekapSummary {
	/** The Tgl Kirim shown, YYYY-MM-DD. */
	date: string;
	/** `uf_tanggal_proses_kirim()`: the only Tgl Kirim that can still be rekap'd and processed. */
	processDate: string;
	/** Approved SO of the date in no rekapan yet. */
	unassigned: number;
	pendingBatches: number;
	pendingOrders: number;
	processedBatches: number;
	processedOrders: number;
	processedTotal: number;
	cancelledOrders: number;
}
