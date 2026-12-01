/**
 * Faktur Penjualan (COT Sales213: tFakturSales0/1/2) — the sales invoices in `dbo.tAR_TRANS`
 * (TipeTrans '02') with their lines in `dbo.tAR_TRANS_Detail`, read-only, for a date range.
 */
export type Option = { value: string; label: string };

/** tSJ1.StatusKembali of the invoice's Surat Jalan. */
export const STATUS_KEMBALI: Option[] = [
	{ value: 'F', label: 'TERIMA FULL' },
	{ value: 'S', label: 'TERIMA SEBAGIAN' }
];

export interface Faktur {
	/** ARID. */
	id: string;
	buktiId: string;
	/** yyyy-MM-dd */
	tgl: string;
	buktiReff: string;
	orderReff: string;
	tglJthTempo: string;
	customerId: string;
	customerName: string;
	salesmanId: string;
	namaSalesman: string;
	ppn: number;
	currId: string;
	totalKotor: number;
	totalPotongan: number;
	totalPPN: number;
	totalNetto: number;
	statusKembali: string;
}

export interface FakturLine {
	/** ARID2. */
	id: string;
	stokId: string;
	namaProduk: string;
	satKecil: string;
	qty: number;
	hrg: number;
	kotor: number;
	pot: number;
	netto: number;
	gudangId: string;
	namaPrinsipal: string;
}
