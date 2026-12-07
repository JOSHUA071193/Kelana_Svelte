/**
 * Retur Penjualan (COT Sales214: tSalesRetur0/1/2 and their History) — a sales return is a
 * `dbo.tSJ1` row with StatusKembali 'R' and its items in `dbo.tSJ2` (TipeTrans '+', goods coming
 * back into a RETUR-BJ warehouse). A draft is StatusProses 0; "Proses Approved Dokumen" numbers it
 * <Initial>/yyMM/RTS/nnnn and books the return invoice (tAR_TRANS TipeTrans 52, …/FKR/…);
 * History shows the processed ones (StatusProses 1).
 */
import { applyPotongan, type Option } from './sales-order';

export type { Option };
export { DARI } from './sales-order';

export type ReturTab = 'retur' | 'history';

export interface Retur {
	/** SJID1. */
	id: string;
	orderId: string;
	/** yyyy-MM-dd */
	tgl: string;
	orderReff: string;
	salesOrderId1: string;
	divisiId: string;
	namaDivisi: string;
	salesmanId: string;
	namaSalesman: string;
	customerId: string;
	customerName: string;
	currId: string;
	ppn: number;
	pot: number;
	keterangan: string;
	totalQty: number;
	totalKotor: number;
	totalPotongan: number;
	totalNetto: number;
}

export interface ReturLine {
	/** SJID2. */
	id: string;
	produkId: string;
	namaProduk: string;
	namaPrinsipal: string;
	satBesar: string;
	satKecil: string;
	isiBesar: number;
	hrgBesar: number;
	hrgKecil: number;
	qty1: number;
	qty3: number;
	qty: number;
	hrg: number;
	kotor: number;
	pot: number;
	netto: number;
	gudangId: string;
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

export interface ReturLookups {
	divisi: Option[];
	salesmen: Option[];
	/** ddw_gudang_bj_retur: active RETUR-BJ warehouses. */
	gudang: Option[];
	/** mMember.PPN, the old `New` default. */
	ppn: number;
}

export interface ReturCustomer extends Record<string, string> {
	customerId: string;
	customerName: string;
	tipeHarga: string;
}

/** dropdown_salesorder_4retur: the customer's finished sales orders (StatusProses 9). */
export interface ReturSo extends Record<string, string> {
	salesOrderId1: string;
	orderId: string;
	tgl: string;
	namaSalesman: string;
	currId: string;
	total: string;
}

/** ddw_mProduk_by_Divisi: the retur's divisi, priced for the customer's Tipe Harga. */
export interface ReturProduk extends Record<string, string> {
	idProduk: string;
	produkId: string;
	namaProduk: string;
	satBesar: string;
	satKecil: string;
	isiBesar: string;
	hargaBesar: string;
	hargaKecil: string;
	/** For the lookup table. */
	harga: string;
}

export interface ReturLineInput {
	qty1: number;
	qty3: number;
	isiBesar: number;
	hrgBesar: number;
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
 * The old Calculate rule of tSalesRetur2: Qty = Besar × Isi + Kecil; Kotor = Besar × Harga Besar +
 * Kecil × Harga Kecil; then the same tiered potongan as a Sales Order line.
 */
export function computeRetur(l: ReturLineInput): { qty: number; kotor: number; pot: number; netto: number } {
	const kotor = r2(l.qty1 * l.hrgBesar + l.qty3 * l.hrgKecil);
	return { qty: l.qty1 * (l.isiBesar || 1) + l.qty3, ...applyPotongan(kotor, l) };
}
