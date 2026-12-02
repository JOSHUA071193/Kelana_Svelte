/**
 * Generate Purchase Order (COT Purchase21: tPurchaseOrder0/1/2 and the History tab) — header
 * `dbo.tPurchaseOrder1`, lines `dbo.tPurchaseOrder2`. A draft is StatusProses 0 / StatusOrder
 * MANUAL of the user who made it; it is always made from a PO Pink (tPraPurchaseOrder1), whose
 * lines it copies at the product's Harga Beli. "Proses Generate Purchase Order" numbers it and
 * moves it to History (StatusProses 1).
 */
export type Option = { value: string; label: string };

/** Kode P.O. — the first part of the P.O number. */
export const KODE_PO: Option[] = [
	{ value: 'R', label: 'R' },
	{ value: 'VM', label: 'VM' },
	{ value: 'TM', label: 'TM' }
];

/** "Dari Netto" of potongan 2: from the gross (B) or from what is left after potongan 1 (N). */
export const DARI: Option[] = [
	{ value: 'B', label: 'BRUTO' },
	{ value: 'N', label: 'NETTO' }
];

export type PoTab = 'draft' | 'history';

export interface PurchaseOrder {
	/** PurchaseOrderID1 */
	id: string;
	orderId: string;
	/** yyyy-mm-dd */
	tgl: string;
	kodePo: string;
	/** OrderReff: the PO Pink number. */
	orderReff: string;
	linkPraPoId: string;
	supplierId: string;
	namaSupplier: string;
	prinsipalId: string;
	namaPrinsipal: string;
	divisiId: string;
	namaDivisi: string;
	currId: string;
	ppn: number;
	pot: number;
	biayaImpor: number;
	keterangan: string;
	totalQty: number;
	totalKotor: number;
	totalPotongan: number;
	/** History adds Biaya Impor, as the old History grid did. */
	totalNetto: number;
}

export interface PoLine {
	/** PurchaseOrderID2 */
	id: string;
	produkId: string;
	namaProduk: string;
	satKecil: string;
	qty: number;
	hrg: number;
	kotor: number;
	pot: number;
	netto: number;
	pot1: number;
	pot2: number;
	pot2Netto: string;
}

/** One row of the PO Pink lookup (ddw_list_Purchase_PO_Pink): processed and not used by a P.O yet. */
export interface PoPinkOption extends Record<string, string> {
	praPoId: string;
	tanggal: string;
	orderId: string;
	jenisTransaksi: string;
	customerName: string;
	prinsipalId: string;
	namaPrinsipal: string;
	supplierId: string;
	namaSupplier: string;
	currId: string;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * The old Calculate rule of tPurchaseOrder2: Kotor = Qty × Harga Beli; potongan 1 from Kotor,
 * potongan 2 from Kotor (BRUTO) or from what is left after potongan 1 (NETTO); the total
 * potongan rounded to 2 decimals; Netto = Kotor − Potongan.
 */
export function computePoLine(qty: number, hrg: number, pot1: number, pot2: number, pot2Netto: string) {
	const kotor = r2(qty * hrg);
	const p1 = r2(kotor * pot1 * 0.01);
	const p2 = r2((pot2Netto === 'B' ? kotor : kotor - p1) * pot2 * 0.01);
	const pot = r2(p1 + p2);
	return { kotor, pot, netto: r2(kotor - pot) };
}
