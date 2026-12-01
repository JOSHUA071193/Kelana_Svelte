/**
 * Tipe Harga Jual › Daftar Prinsipal › Edit Harga Barang (COT mTipeHarga2 / mTipeHarga3):
 * `dbo.mProdukTipeHarga`, one selling price per product per Tipe Harga (key MemberID + IDProduk + TipeHarga).
 */
export type Option = { value: string; label: string };

export interface PrinsipalHarga {
	prinsipalId: string;
	namaPrinsipal: string;
	/** Products of the principal. */
	jumlahBarang: number;
	/** Per TipeHarga: products with a Harga Kecil above 0. */
	berharga: Record<string, number>;
}

export interface HargaBarang {
	/** IDProduk. */
	id: string;
	produkId: string;
	namaProduk: string;
	satKecil: string;
	hargaKecil: number;
}
