/**
 * Terima SJ Customer: the hour a customer received its Surat Jalan, noted on the draft
 * (`dbo.sd_SJ_Draft1.JamTerima / NoteJamTerima / FlagJamTerima`).
 */

/** One Surat Jalan with who delivered it and, once noted, when it was received. */
export interface TerimaSj {
	/** `UrutID1` of the SO (= of its Surat Jalan). */
	id: string;
	/** YYYY-MM-DD. */
	deliveryDate: string;
	sjNumber: string;
	soNumber: string;
	recipientName: string;
	address: string;
	/** `JamKirim`, "HH:MM - HH:MM". */
	deliveryTime: string;
	expedition: string;
	driverName: string;
	vehicleNumber: string;
	/** Already noted as received. */
	received: boolean;
	/** HH:mm; '' until noted. */
	receivedTime: string;
	note: string;
	receivedBy: string;
	/** YYYY-MM-DD HH:mm. */
	receivedAt: string;
	/** The received hour may still be taken back (only on the delivery day itself, as the old page). */
	canUndo: boolean;
	/** The received hour against the `deliveryTime` window — see {@link TerimaSjStatus}. */
	status: TerimaSjStatus;
	/** Minutes outside the window: after its end when late, before its start when early; 0 otherwise. */
	offMinutes: number;
}

/**
 * "Diterima" is a received hour with no window to judge it by (`JamKirim` empty or unreadable).
 * Stored as the label so the grid's checklist filter and the summary tiles share one value.
 */
export type TerimaSjStatus = 'Belum diterima' | 'Tepat waktu' | 'Terlambat' | 'Lebih awal' | 'Diterima';

/** One driver's run on the Monitoring tab. */
export interface TerimaSjDriverSummary {
	/** '' when the Surat Jalan is on no delivery yet. */
	driverName: string;
	expedition: string;
	vehicleNumber: string;
	total: number;
	received: number;
	late: number;
}

/** The Monitoring tab's overview of one Tgl Kirim — always the whole day, whatever the grid filters. */
export interface TerimaSjSummary {
	total: number;
	received: number;
	onTime: number;
	late: number;
	early: number;
	/** Average minutes late among the late ones; 0 when none. */
	avgLateMinutes: number;
	/** Latest received hour noted, HH:mm; '' when none. */
	lastReceivedTime: string;
	/** Most still-to-receive first. */
	drivers: TerimaSjDriverSummary[];
}

export type TerimaSjTab = 'terima' | 'history' | 'monitoring';
