/**
 * Master Barang — `dbo.mProduk` where TipeBarang = 'BJ' (COT controller mBarang0). One table,
 * three menus that differ in what they show and allow:
 *
 *   purchase (Purchase112, mBarang1)           full form, incl. Mata Uang & Harga Beli
 *   sales    (Sales122,    mBarang1_Sales)     same, without Mata Uang & Harga Beli
 *   inventory(Inventory114, mBarang1_Inventory) no create, only Barcode & Keterangan editable
 */
export type BarangVariant = 'purchase' | 'sales' | 'inventory';

export interface Barang {
	/** IDProduk (identity). */
	id: string;
	produkId: string;
	namaProduk: string;
	produkGroup: string;
	produkSubGroup: string;
	kenaPpn: boolean;
	aktif: boolean;
	divisiId: string;
	namaDivisi: string;
	prinsipalId: string;
	namaPrinsipal: string;
	supplierId: string;
	namaSupplier: string;
	barcode: string;
	keterangan: string;
	satKecil: string;
	listPrice: number;
	hargaJualPpn: number;
	tinggi: number;
	lebar: number;
	panjang: number;
	berat: number;
	minStok: number;
	maxStok: number;
	umurStok: number;
	/** Only on the purchase variant — never sent to Sales or Inventory. */
	currId?: string;
	hargaBeli?: number;
}

export interface BarangLookups {
	divisi: { value: string; label: string }[];
	prinsipal: { value: string; label: string }[];
	supplier: { value: string; label: string }[];
	produkGroup: { value: string; label: string }[];
	currency: { value: string; label: string }[];
}
