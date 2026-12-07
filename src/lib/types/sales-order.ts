/**
 * Generate Sales Order (COT Sales211: tSalesOrder0/1/11/2 and the History tab) — `dbo.tSalesOrder1`
 * (header) and `dbo.tSalesOrder2` (lines). A draft is StatusProses 0 and belongs to the user who
 * made it; "Proses Generate Surat Jalan" numbers it and moves it on (StatusProses 1); History
 * shows the finished ones (StatusProses 9). Only StatusOrder MANUAL and KONTRAK are handled here.
 */
export type Option = { value: string; label: string };

export const STATUS_ORDER: Option[] = [
	{ value: 'MANUAL', label: 'MANUAL' },
	{ value: 'KONTRAK', label: 'KONTRAK' }
];

/** "Dari Netto" of potongan 2–5: from the gross (B) or from what is left after the earlier ones (N). */
export const DARI: Option[] = [
	{ value: 'B', label: 'BRUTO' },
	{ value: 'N', label: 'NETTO' }
];

/** Monitoring Proses Sales Order: why the Surat Jalan process held an order back. */
export const STATUS_PROSES_MONITORING: Option[] = [
	{ value: '2', label: 'STOK N/A' },
	{ value: '3', label: 'KREDIT LIMIT' },
	{ value: '4', label: 'DUE DATE' },
	{ value: '7', label: 'GAGAL PROSES' }
];

/** A line's own Status Proses on the monitoring detail. */
export const STATUS_PROSES_LINE: Option[] = [
	{ value: '0', label: 'STOK N/A' },
	{ value: '1', label: 'OK' },
	{ value: '8', label: 'LOST ORDER' }
];

export const statusLabel = (list: Option[], v: number) => list.find((o) => o.value === String(v))?.label ?? String(v);

export interface SalesOrder {
	/** SalesOrderID1. */
	id: string;
	orderId: string;
	/** yyyy-MM-dd */
	tgl: string;
	orderReff: string;
	statusOrder: string;
	statusProses: number;
	divisiId: string;
	namaDivisi: string;
	salesmanId: string;
	namaSalesman: string;
	customerId: string;
	customerName: string;
	gudangId: string;
	namaGudang: string;
	prinsipalId: string;
	currId: string;
	ppn: number;
	pot: number;
	keterangan: string;
	totalQty: number;
	totalKotor: number;
	totalPotongan: number;
	totalNetto: number;
}

export interface SoLine {
	/** SalesOrderID2. */
	id: string;
	idProduk: string;
	produkId: string;
	namaProduk: string;
	satKecil: string;
	qty: number;
	hrg: number;
	kotor: number;
	pot: number;
	netto: number;
	sisaStokAkhir: number;
	statusProses: number;
	pot1: number;
	pot2: number;
	pot3: number;
	pot4: number;
	pot5: number;
	pot2Netto: string;
	pot3Netto: string;
	pot4Netto: string;
	pot5Netto: string;
}

export interface SoLookups {
	divisi: Option[];
	/** Active salesmen; `divisiId` narrows them to the order's divisi, as the old lookup did. */
	salesmen: { value: string; label: string; divisiId: string }[];
	gudang: Option[];
}

/** One row of the customer lookup (the salesman's MasterList). */
export interface SoCustomer extends Record<string, string> {
	customerId: string;
	customerName: string;
	customerAddress: string;
	tipeHarga: string;
}

/** One row of the product lookup (the order's divisi, priced for the customer's Tipe Harga). */
export interface SoProduk extends Record<string, string> {
	idProduk: string;
	produkId: string;
	namaProduk: string;
	namaPrinsipal: string;
	satKecil: string;
	/** Harga Jual, as text for the lookup table; `hargaJual` below is the number. */
	harga: string;
	hargaJual: string;
}

export interface LineInput {
	qty3: number;
	hrgKecil: number;
	pot1: number;
	pot2: number;
	pot3: number;
	pot4: number;
	pot5: number;
	pot2Netto: string;
	pot3Netto: string;
	pot4Netto: string;
	pot5Netto: string;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * The old Calculate rule of tSalesOrder2: Kotor = Qty × Harga; potongan 1 from Kotor, then each
 * of 2–5 from Kotor (BRUTO) or from what is left after the earlier ones (NETTO); every step kept
 * at 2 decimals as the SQL decimals did, the total potongan rounded to whole rupiah;
 * Netto = Kotor − Potongan (Ongkir is always 0 on this form).
 */
export function computeLine(l: LineInput): { qty: number; kotor: number; pot: number; netto: number } {
	const kotor = r2(l.qty3 * l.hrgKecil);
	return { qty: l.qty3, ...applyPotongan(kotor, l) };
}

/** The tiered potongan of the old Calculate rules (Sales Order, Retur), from a line's Kotor. */
export function applyPotongan(
	kotor: number,
	l: Pick<LineInput, 'pot1' | 'pot2' | 'pot3' | 'pot4' | 'pot5' | 'pot2Netto' | 'pot3Netto' | 'pot4Netto' | 'pot5Netto'>
): { kotor: number; pot: number; netto: number } {
	const p1 = r2(kotor * l.pot1 * 0.01);
	let netto = r2(kotor - p1);
	const next = (pct: number, dari: string) => r2((dari === 'B' ? kotor : netto) * pct * 0.01);
	const p2 = next(l.pot2, l.pot2Netto);
	netto = r2(kotor - p1 - p2);
	const p3 = next(l.pot3, l.pot3Netto);
	netto = r2(kotor - p1 - p2 - p3);
	const p4 = next(l.pot4, l.pot4Netto);
	netto = r2(kotor - p1 - p2 - p3 - p4);
	const p5 = next(l.pot5, l.pot5Netto);
	const pot = Math.round(p1 + p2 + p3 + p4 + p5);
	return { kotor, pot, netto: r2(kotor - pot) };
}
