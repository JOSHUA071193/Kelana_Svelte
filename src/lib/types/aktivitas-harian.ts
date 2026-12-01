import type { PaginatedResult } from '$lib/types';
import type { MemberInfo } from '$lib/types/member';

/**
 * Aktivitas Harian (COT Sales217) and Aktivitas Harian Salesman (Sales218) — both pages of
 * tSalesAktivitasHarian over `dbo.tAktivitasHarian`: a dated visit note (customer, Judul,
 * Deskripsi, one attached file "Berkas") of a salesman. Each user sees the open entries they
 * entered (StatusProses 0); "Proses" closes one (StatusProses 1). On the Salesman page the
 * salesman is the one linked to the user's login (aspnet_Users.SalesmanID).
 */
export type AktivitasMode = 'harian' | 'salesman';

export interface Aktivitas {
	/** LineID. */
	id: string;
	/** yyyy-MM-dd */
	tgl: string;
	salesmanId: string;
	namaSalesman: string;
	customerId: string;
	customerName: string;
	judul: string;
	deskripsi: string;
	fileName: string;
	contentType: string;
	length: number;
	/** ISO date-time. */
	createdAt: string;
	createdBy: string;
}

export interface AktivitasOption extends Record<string, string> {
	value: string;
	label: string;
}

export const isImage = (contentType: string) => contentType.startsWith('image/');

export interface AktivitasPageData {
	mode: AktivitasMode;
	memberId: number;
	member: MemberInfo | null;
	result: PaginatedResult<Aktivitas>;
	salesmen: AktivitasOption[];
	customers: AktivitasOption[];
	/** Salesman page: the login's own salesman, or null when the user is not linked to one. */
	linked: AktivitasOption | null;
}
