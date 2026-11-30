/**
 * Monitoring FG (route `monitoring-fg`) — how far one Tgl Kirim's goods have got, by their
 * barcode labels (`sd_SO_bcode`): scanned at production (`ProStok2_Scan`), as finished goods
 * (`inv_Stok2_Scan`) and when loaded for delivery (`Mobile_Scan_Delivery`, approved scans); plus
 * each SJ's quantity against what was loaded, and the delivery runs. Replaces the old
 * `MonitoringPengiriman.aspx` and `MonitoringFG.aspx`.
 */

export type MonitoringTab = 'so' | 'barcode' | 'sj' | 'delivery';

/** Where one label is: the last stage it was scanned at. */
export type BarcodeStage = 'Terkirim' | 'Siap kirim' | 'Di produksi' | 'Belum produksi';

/** One SO's labels against the delivery scan. */
export type SoDeliveryStatus = 'Lengkap' | 'Kurang' | 'Belum di-scan';

export interface MonitoringBarcode {
	/** `BCodeID`. */
	id: string;
	soId: string;
	soNumber: string;
	sjNumber: string;
	rekapan: string;
	recipientName: string;
	barcode: string;
	productId: string;
	productName: string;
	qty: number;
	/** YYYY-MM-DD HH:mm; '' when not scanned at that stage. */
	producedAt: string;
	finishedAt: string;
	sentAt: string;
	sentBy: string;
	stage: BarcodeStage;
}

export interface MonitoringSo {
	/** `UrutID1`. */
	id: string;
	soNumber: string;
	sjNumber: string;
	rekapan: string;
	recipientName: string;
	address: string;
	labels: number;
	produced: number;
	finished: number;
	sent: number;
	/** Labels not yet scanned for delivery. */
	remaining: number;
	status: SoDeliveryStatus;
	/** Latest delivery scan, YYYY-MM-DD HH:mm; '' when none. */
	lastSentAt: string;
	lastSentBy: string;
}

/** One SJ's quantity against the approved delivery scans — the old "Terpenuhi". */
export type SjQtyStatus = 'Terpenuhi' | 'Kurang' | 'Belum dikirim';

/** One product line of an SJ (`sd_SJ_Draft2`, summed per product). */
export interface MonitoringSjItem {
	productId: string;
	productName: string;
	unit: string;
	/** `QtyProses`. */
	qty: number;
	/** Labels scanned for delivery: label Qty × kemasan Ukuran. */
	qtySent: number;
	/** qty − qtySent; negative when more was loaded than ordered. */
	qtyRemaining: number;
}

export interface MonitoringSj {
	/** `UrutID1` — the SO the SJ belongs to. */
	id: string;
	sjNumber: string;
	soNumber: string;
	customer: string;
	address: string;
	items: number;
	/** QtyProses × HargaJual. */
	value: number;
	qty: number;
	qtySent: number;
	qtyRemaining: number;
	status: SjQtyStatus;
}

/** One SJ on a delivery run (`inv_Delivery2` under `inv_Delivery1`). */
export interface MonitoringDelivery {
	/** `DeliveryID2`. */
	id: string;
	/** The run's NoBukti. */
	deliveryNumber: string;
	sjNumber: string;
	soNumber: string;
	recipientName: string;
	address: string;
	rack: string;
	items: number;
	/** `TotalBarcode`. */
	packages: number;
	expedition: string;
	vehicle: string;
	driver: string;
	/** The run's `StatusApprove`. */
	approval: 'Approve' | 'Belum approve';
	approvedBy: string;
	/** YYYY-MM-DD HH:mm; '' when not approved. */
	approvedAt: string;
}

export interface MonitoringGroup {
	/** Scanning user; '' when none. */
	label: string;
	labels: number;
	sent: number;
	orders: number;
	/** First and last delivery scan, YYYY-MM-DD HH:mm. */
	firstAt: string;
	lastAt: string;
}

export interface MonitoringSummary {
	orders: number;
	ordersComplete: number;
	/** SOs with no label scanned for delivery yet. */
	ordersUntouched: number;
	labels: number;
	labelsSent: number;
	/** Labels per stage. */
	stages: Record<BarcodeStage, number>;
	firstSentAt: string;
	lastSentAt: string;
	/** Per scanning user: what each loaded. */
	users: MonitoringGroup[];
	/** When the day was read from the database, YYYY-MM-DD HH:mm:ss. */
	readAt: string;
}
