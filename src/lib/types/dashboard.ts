export interface DashboardMonth {
	/** yyyy-mm */
	month: string;
	soCount: number;
	netto: number;
}

export interface DashboardSo {
	id: string;
	orderId: string;
	tgl: string;
	customer: string;
	salesman: string;
	netto: number;
}

export interface DashboardTopCustomer {
	customerId: string;
	customer: string;
	soCount: number;
	netto: number;
}

export interface DashboardData {
	/** yyyy-mm-dd of the database server's today, so "bulan ini" means the same everywhere. */
	today: string;
	salesThisMonth: { netto: number; soCount: number };
	salesLastMonth: { netto: number; soCount: number };
	salesYtd: { netto: number; soCount: number };
	sjThisMonth: number;
	sjLastMonth: number;
	poOpen: { count: number; oldest: string | null };
	counts: { customerAktif: number; barangAktif: number; supplier: number };
	monthly: DashboardMonth[];
	recentSo: DashboardSo[];
	topCustomers: DashboardTopCustomer[];
}
