/**
 * List Packing Produksi — what has to be packed for one Tgl Kirim and where it goes: every SO
 * line approved and processed for that day (not cancelled), with its weight (Qty × Berat of the
 * item). Replaces the old `ListPackingProduksi.aspx` (`sp_rpt_list_packing_produksi`), which was
 * picked by production date and read the next day's deliveries.
 */

export type ListPackingTab = 'so' | 'barang' | 'detail';

/** One SO line (`sd_SO2`). */
export interface PackingLine {
	/** `UrutID2`. */
	id: string;
	soId: string;
	soNumber: string;
	sjNumber: string;
	channel: string;
	rekapan: string;
	customerId: string;
	customerName: string;
	grade: string;
	recipientName: string;
	address: string;
	phone: string;
	/** Tgl Kirim, YYYY-MM-DD. */
	deliveryDate: string;
	deliveryTime: string;
	productId: string;
	productName: string;
	unit: string;
	/** `QtyProses`. */
	qty: number;
	/** Kg per unit (`Berat`). */
	weight: number;
	/** qty × weight. */
	totalWeight: number;
}

/** One SO with its lines summed — the old "Rekap" tab. */
export interface PackingSo {
	/** `UrutID1`. */
	id: string;
	soNumber: string;
	sjNumber: string;
	channel: string;
	rekapan: string;
	customerId: string;
	customerName: string;
	grade: string;
	recipientName: string;
	address: string;
	/** The delivery address master's postcode (by DeliveryID), else the SO's KodePosPenerima, else five digits in its address; '' when none. */
	postcode: string;
	phone: string;
	/** Tgl Kirim, YYYY-MM-DD. */
	deliveryDate: string;
	deliveryTime: string;
	items: number;
	totalWeight: number;
}

/** One item over every SO of the day. */
export interface PackingProduct {
	/** `ProdukID`. */
	id: string;
	productName: string;
	unit: string;
	weight: number;
	orders: number;
	qty: number;
	totalWeight: number;
}

export interface PackingSummary {
	orders: number;
	lines: number;
	products: number;
	totalWeight: number;
	/** When the day was read from the database, YYYY-MM-DD HH:mm:ss. */
	readAt: string;
}
