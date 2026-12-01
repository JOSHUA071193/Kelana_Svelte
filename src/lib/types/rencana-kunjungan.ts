/** Weekdays of a visit plan, as dbo.view_harikunjungan (HariKunjungan 2 = Senin … 7 = Sabtu). */
export const HARI = [
	{ value: 2, label: 'SENIN' },
	{ value: 3, label: 'SELASA' },
	{ value: 4, label: 'RABU' },
	{ value: 5, label: 'KAMIS' },
	{ value: 6, label: 'JUMAT' },
	{ value: 7, label: 'SABTU' }
] as const;

export interface SalesmanPlan {
	salesmanId: string;
	namaSalesman: string;
	/** Planned customers per HariKunjungan. */
	perHari: Record<number, number>;
}

export interface PlanRow {
	/** KunjunganID. */
	id: string;
	hari: number;
	namaHari: string;
	customerId: string;
	customerName: string;
	kota: string;
	areaSales: string;
}

export interface PlanCandidate {
	customerId: string;
	customerName: string;
	kota: string;
	areaSales: string;
}

export const isHari = (v: number) => HARI.some((h) => h.value === v);
