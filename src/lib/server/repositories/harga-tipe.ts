import { queryWith, runTx, sql } from '$lib/server/db';
import type { HargaBarang, Option, PrinsipalHarga } from '$lib/types/harga-tipe';

/**
 * Daftar Prinsipal under Tipe Harga Jual, and its "Edit Harga Barang" (COT mTipeHarga2/3,
 * Entry_MasterListHarga). The old screens joined products on ProdukID alone and kept the chosen
 * principal and tipe in aspnet_Users_Parameters; here rows match on IDProduk (the table's key)
 * within the member, and the choice travels with each request.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());

export async function listTipeHarga(memberId: number): Promise<Option[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT TipeHarga, NamaTipeHarga FROM dbo.mTipeHarga WHERE MemberID = @memberId ORDER BY TipeHarga`,
		{ memberId }
	);
	return rows.map((r) => ({ value: s(r.TipeHarga), label: s(r.NamaTipeHarga) }));
}

/** mTipeHarga2: the member's principals (old order PrinsipalID), with product and priced counts. */
export async function listPrinsipalHarga(memberId: number): Promise<PrinsipalHarga[]> {
	const [prinsipal, priced] = await Promise.all([
		queryWith<Record<string, unknown>>(
			`SELECT a.PrinsipalID, a.NamaPrinsipal,
			        (SELECT COUNT(*) FROM dbo.mProduk p WHERE p.MemberID = a.MemberID AND p.PrinsipalID = a.PrinsipalID) AS Jumlah
			 FROM dbo.mPrinsipal a WHERE a.MemberID = @memberId ORDER BY a.PrinsipalID`,
			{ memberId }
		),
		queryWith<Record<string, unknown>>(
			`SELECT p.PrinsipalID, h.TipeHarga, COUNT(*) AS n
			 FROM dbo.mProdukTipeHarga h
			 INNER JOIN dbo.mProduk p ON p.MemberID = h.MemberID AND p.IDProduk = h.IDProduk
			 WHERE h.MemberID = @memberId AND ISNULL(h.HargaKecil, 0) > 0
			 GROUP BY p.PrinsipalID, h.TipeHarga`,
			{ memberId }
		)
	]);
	return prinsipal.map((r) => {
		const id = s(r.PrinsipalID);
		const berharga: Record<string, number> = {};
		for (const p of priced) if (s(p.PrinsipalID) === id) berharga[s(p.TipeHarga)] = Number(p.n);
		return { prinsipalId: id, namaPrinsipal: s(r.NamaPrinsipal), jumlahBarang: Number(r.Jumlah ?? 0), berharga };
	});
}

/**
 * "Edit Harga Barang": first adds a 0 price (StatusHargaKhusus 'R', 2020-01-01 … 2050-12-31, as
 * the old refresh) for every product of the principal that has none for this tipe, then returns
 * the principal's prices (old order NamaProduk). Returns how many rows were added too.
 */
export async function openHarga(memberId: number, prinsipalId: string, tipeHarga: string): Promise<{ added: number; rows: HargaBarang[] }> {
	return runTx(async (tx) => {
		const req = () =>
			new sql.Request(tx)
				.input('memberId', sql.Int, memberId)
				.input('prinsipalId', sql.VarChar(25), prinsipalId)
				.input('tipe', sql.VarChar(1), tipeHarga);
		const ins = await req().query(`
			INSERT INTO dbo.mProdukTipeHarga (MemberID, IDProduk, ProdukID, TipeHarga, HargaBesar, HargaSedang, HargaKecil,
			                                  StatusHargaKhusus, TanggalAwal, TanggalAkhir)
			SELECT p.MemberID, p.IDProduk, p.ProdukID, @tipe, 0, 0, 0, 'R', '2020-01-01', '2050-12-31'
			FROM dbo.mProduk p
			WHERE p.MemberID = @memberId AND p.PrinsipalID = @prinsipalId
			  AND NOT EXISTS (SELECT 1 FROM dbo.mProdukTipeHarga h WITH (UPDLOCK, HOLDLOCK)
			                  WHERE h.MemberID = p.MemberID AND h.IDProduk = p.IDProduk AND h.TipeHarga = @tipe)`);
		const list = await req().query(`
			SELECT h.IDProduk, p.ProdukID, p.NamaProduk, p.SatKecil, h.HargaKecil
			FROM dbo.mProdukTipeHarga h
			INNER JOIN dbo.mProduk p ON p.MemberID = h.MemberID AND p.IDProduk = h.IDProduk
			WHERE h.MemberID = @memberId AND h.TipeHarga = @tipe AND p.PrinsipalID = @prinsipalId
			ORDER BY p.NamaProduk, p.ProdukID`);
		return {
			added: ins.rowsAffected[0] ?? 0,
			rows: (list.recordset as Record<string, unknown>[]).map((r) => ({
				id: String(r.IDProduk),
				produkId: s(r.ProdukID),
				namaProduk: s(r.NamaProduk),
				satKecil: s(r.SatKecil),
				hargaKecil: Number(r.HargaKecil ?? 0)
			}))
		};
	});
}

/** The old Edit: Harga Kecil of one product for one tipe, within the member and principal. */
export async function updateHargaKecil(memberId: number, prinsipalId: string, tipeHarga: string, idProduk: number, harga: number): Promise<boolean> {
	const r = await queryWith<{ affected: number }>(
		`UPDATE h SET HargaKecil = @harga
		 FROM dbo.mProdukTipeHarga h
		 INNER JOIN dbo.mProduk p ON p.MemberID = h.MemberID AND p.IDProduk = h.IDProduk
		 WHERE h.MemberID = @memberId AND h.TipeHarga = @tipe AND h.IDProduk = @idProduk AND p.PrinsipalID = @prinsipalId;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, prinsipalId, tipe: tipeHarga, idProduk, harga }
	);
	return (r[0]?.affected ?? 0) > 0;
}
