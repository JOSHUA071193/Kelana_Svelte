/**
 * Report › Mobile App › Aktivitas (COT ReportMOB01: ReportMobile, ReportMobile_01-04). The mobile
 * app's days (tAbsen1) within the user's saved range (aspnet_Users_Parameters TglStart / TglEnd),
 * and for the chosen day its Visits (with the check-in photos) and Calls (with the uploaded
 * berkas). Print: rpt_mobile_aktivitas (Visit) and rpt_mobile_aktivitas2 (Call).
 */

export type AktivitasTipe = 'Visit' | 'Call';

export interface MobileTanggal {
	id: string;
	/** yyyy-MM-dd. */
	tgl: string;
	isOpen: boolean;
	/** 'yyyy-MM-dd HH:mm' or ''. */
	createdAt: string;
	visit: number;
	call: number;
}

export interface MobileFile {
	/** AbsenID3. */
	id: string;
	fileName: string;
	contentType: string;
	length: number;
	uploadedAt: string;
}

export interface MobileAktivitas {
	/** AbsenID2. */
	id: string;
	userName: string;
	customerId: string;
	customerName: string;
	/** Visit: check in / check out ('yyyy-MM-dd HH:mm' or ''). */
	tglFoto: string;
	tglFotoOut: string;
	/** Visit: metres from the customer's location, at check in / check out. */
	deviasi: number | null;
	deviasiOut: number | null;
	tglDeskripsi: string;
	judul: string;
	deskripsi: string;
	dateEdit: string;
	/** Visit: the photos; Call: the berkas. */
	files: MobileFile[];
}

/** One row of sp_rpt_mobile_aktivitas. */
export interface MobileAktivitasCetak {
	tglRencana: string;
	namaKaryawan: string;
	customerName: string;
	deviasi: number | null;
	tglDeskripsi: string;
	tglFoto: string;
	tglFotoOut: string;
	kategori: string;
	deskripsi: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
/** 'yyyy-MM-dd[ HH:mm]' → 'dd-MMM-yyyy[ HH:mm]' (`months` for the print's English names). */
export function tglMobile(v: string, months: string[] = MONTHS): string {
	if (!v) return '';
	const [d, t] = v.split(' ');
	const [y, m, dd] = d.split('-');
	return `${dd}-${months[Number(m) - 1]}-${y}${t ? ` ${t}` : ''}`;
}
