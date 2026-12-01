/**
 * PO Pink / Permintaan Impor Barang (COT Sales221: tPraPurchaseOrder0/1/2 and their History) —
 * a request to import goods, `dbo.tPraPurchaseOrder1` with its items in `dbo.tPraPurchaseOrder2`.
 * PO-Stok asks for a quantity outright; PO-Sales starts from what was sold: the part the main
 * warehouse (G01) holds goes on the "PO Putih" (Qty_Available), the rest on the "PO Pink" (Qty).
 * A draft is StatusProses 0; "Proses" numbers it <Initial>/<yyyy>/<KodePO>/nnnn (StatusProses 1,
 * the Cetak tab), where it can be printed or — until Purchase makes a PO of it — cancelled.
 */
export type PinkTab = 'po-pink' | 'cetak';

export type Option = { value: string; label: string };

export const JENIS: Option[] = [
	{ value: 'Stok', label: 'PO-Stok' },
	{ value: 'Sales', label: 'PO-Sales' }
];
export const jenisLabel = (v: string) => JENIS.find((o) => o.value === v)?.label ?? v;

export interface PoPink {
	/** PraPOID1. */
	id: string;
	orderId: string;
	/** yyyy-MM-dd */
	tanggal: string;
	jenisTransaksi: string;
	prinsipalId: string;
	namaPrinsipal: string;
	customerId: string;
	customerName: string;
	/** Cetak tab: the Purchase Order made from it (tPurchaseOrder1.OrderID), if any. */
	reffPo: string;
	totalPink: number;
	totalPutih: number;
}

export interface PinkLine {
	/** PraPOID2. */
	id: string;
	idProduk: string;
	stokId: string;
	namaProduk: string;
	satuan: string;
	qtySo: number;
	qtyAvailable: number;
	qty: number;
	/** Stock in the main warehouse (G01) now. */
	qtyAkhir: number;
}

export interface PinkProduk extends Record<string, string> {
	idProduk: string;
	produkId: string;
	namaProduk: string;
	satKecil: string;
	/** For the lookup table; `stok` is the number. */
	qtyAkhir: string;
	stok: string;
}

export interface PinkLookups {
	prinsipal: Option[];
}

/**
 * The old Calculate rule of tPraPurchaseOrder2: on a PO-Sales the warehouse covers what it can —
 * Qty PO Putih = min(stock, Qty Sales) — and the PO Pink is the rest. A PO-Stok takes Qty as typed.
 */
export function computePink(jenis: string, input: { qty: number; qtySo: number; qtyAkhir: number }): { qty: number; qtySo: number; qtyAvailable: number } {
	if (jenis !== 'Sales') return { qty: input.qty, qtySo: 0, qtyAvailable: 0 };
	const qtyAvailable = Math.max(0, Math.min(input.qtyAkhir, input.qtySo));
	return { qty: input.qtySo - qtyAvailable, qtySo: input.qtySo, qtyAvailable };
}

/** What the print page shows (sp_rpt_sales_CetakPO_Pink). */
export interface PinkCetak {
	orderId: string;
	tanggal: string;
	customerName: string;
	namaPrinsipal: string;
	noPo: string;
	lines: { produkId: string; namaProduk: string; qty: number; qtyAvailable: number }[];
}
