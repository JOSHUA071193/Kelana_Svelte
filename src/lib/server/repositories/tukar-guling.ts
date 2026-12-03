import { queryWith, runTx, sql } from "$lib/server/db";
import {
  buildFilterSql,
  buildOrderBy,
  type SqlColumnMap,
} from "$lib/server/services/sql-filter";
import type { PaginatedResult, PaginationParams } from "$lib/types";
import {
  TG_KIND,
  type TgCetak,
  type TgCustomer,
  type TgKind,
  type TgLine,
  type TgLookups,
  type TgProduk,
  type TgTab,
  type TgTotals,
  type TukarGuling,
} from "$lib/types/tukar-guling";

/**
 * Tukar Guling Keluar / Masuk — see $lib/types/tukar-guling. The grids are tKSM_TGK1 /
 * tKSP_TGM1 and their _History, the item rules tKSM2 / tKSP2's, and the approval
 * sp_Approved_KSM_TGK / sp_Approved_KSP_TGM, run in one transaction with the same numbers. Both
 * kinds are the same records apart from the constants below. Everything is limited to the
 * user's member; the joins carry the member too.
 */

const KIND: Record<
  TgKind,
  {
    doc: string;
    trans: string | null;
    gudang: "GudangIDAsal" | "GudangIDTujuan";
    cabang: "CabangIDAwal" | "CabangIDTujuan";
    tipe: "-" | "+";
    key: string;
  }
> = {
  keluar: {
    doc: "53-KOREKSI",
    trans: "KSM-TGK",
    gudang: "GudangIDAsal",
    cabang: "CabangIDAwal",
    tipe: "-",
    key: "TGK",
  },
  masuk: {
    doc: "03-KOREKSI",
    trans: "KSP-TGM",
    gudang: "GudangIDTujuan",
    cabang: "CabangIDTujuan",
    tipe: "+",
    key: "TGM",
  },
  // Koreksi Stok (tKSM1 / tKSP1, sp_Approved_KSM / sp_Approved_KSP): JenisTransaksi NULL.
  minus: {
    doc: "53-KOREKSI",
    trans: null,
    gudang: "GudangIDAsal",
    cabang: "CabangIDAwal",
    tipe: "-",
    key: "KSM",
  },
  plus: {
    doc: "03-KOREKSI",
    trans: null,
    gudang: "GudangIDTujuan",
    cabang: "CabangIDTujuan",
    tipe: "+",
    key: "KSP",
  },
};
const transSql = (kind: TgKind) =>
  KIND[kind].trans === null ? "NULL" : `'${KIND[kind].trans}'`;
const isKoreksi = (kind: TgKind) => KIND[kind].trans === null;

const s = (v: unknown) => (v == null ? "" : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => "\\" + ch);
const isoDate = (v: unknown) =>
  v instanceof Date ? v.toISOString().slice(0, 10) : "";
const isoMinute = (v: unknown) =>
  v instanceof Date ? v.toISOString().slice(0, 16).replace("T", " ") : "";

/** The kind's documents of the member (constants only, no user input). */
const own = (kind: TgKind, alias = "a") =>
  `${alias}.MemberID = @memberId AND ${alias}.JenisDokumen = '${KIND[kind].doc}' AND ${alias}.JenisTransaksi ${KIND[kind].trans === null ? "IS NULL" : `= '${KIND[kind].trans}'`}`;
const status = (tab: TgTab) => (tab === "draft" ? 0 : 1);

const from = (kind: TgKind, tab: TgTab) => `FROM dbo.tStok1 a
	LEFT JOIN dbo.mGudang d ON d.MemberID = a.MemberID AND d.GudangID = a.${KIND[kind].gudang}
	LEFT JOIN dbo.mDivisi f ON f.MemberID = a.MemberID AND f.DivisiID = a.DivisiID
	LEFT JOIN dbo.mCustomer g ON g.MemberID = a.MemberID AND g.CustomerID = a.CustomerID
	LEFT JOIN dbo.mEkspedisi k ON k.MemberID = a.MemberID AND k.EkspedisiID = a.EkspedisiID
	OUTER APPLY (SELECT COUNT(*) AS TotalItem, SUM(ISNULL(x.Qty, 0)) AS TotalQty FROM dbo.tStok2 x WHERE x.StokID1 = a.StokID1) t
	WHERE ${own(kind)} AND a.StatusProses = ${status(tab)}`;

const COLUMN_MAP: SqlColumnMap = {
  orderId: "a.OrderID",
  tgl: "a.Tgl",
  orderReff: "a.OrderReff",
  namaDivisi: "f.NamaDivisi",
  customerName: "g.CustomerName",
  namaGudang: "d.NamaGudang",
  namaEkspedisi: "k.NamaEkspedisi",
  keterangan: "a.Keterangan",
  tglProses: "a.DateDelete",
  totalItem: "ISNULL(t.TotalItem, 0)",
  totalQty: "ISNULL(t.TotalQty, 0)",
};
const SEARCH = [
  "a.OrderID",
  "a.OrderReff",
  "g.CustomerName",
  "d.NamaGudang",
  "k.NamaEkspedisi",
  "a.Keterangan",
];

const select = (
  kind: TgKind,
) => `a.StokID1, a.OrderID, a.Tgl, a.OrderReff, a.DivisiID, f.NamaDivisi, a.CustomerID, g.CustomerName,
	a.Alamat, a.CP1, a.NoHP, a.${KIND[kind].gudang} AS GudangID, d.NamaGudang, a.EkspedisiID, k.NamaEkspedisi, a.Keterangan, a.DateDelete,
	ISNULL(t.TotalItem, 0) AS TotalItem, ISNULL(t.TotalQty, 0) AS TotalQty`;

function mapRow(r: Record<string, unknown>): TukarGuling {
  return {
    id: String(r.StokID1),
    orderId: s(r.OrderID),
    tgl: isoDate(r.Tgl),
    orderReff: s(r.OrderReff),
    divisiId: s(r.DivisiID),
    namaDivisi: s(r.NamaDivisi),
    customerId: s(r.CustomerID),
    customerName: s(r.CustomerName),
    alamat: s(r.Alamat),
    cp1: s(r.CP1),
    noHp: s(r.NoHP),
    gudangId: s(r.GudangID),
    namaGudang: s(r.NamaGudang),
    ekspedisiId: r.EkspedisiID == null ? "" : String(r.EkspedisiID),
    namaEkspedisi: s(r.NamaEkspedisi),
    keterangan: s(r.Keterangan),
    tglProses: isoMinute(r.DateDelete),
    totalItem: n(r.TotalItem),
    totalQty: n(r.TotalQty),
  };
}

/** grid1 of the draft / history controllers (old order StokID1 desc). */
export async function listTukarGuling(
  memberId: number,
  kind: TgKind,
  tab: TgTab,
  params: PaginationParams,
): Promise<PaginatedResult<TukarGuling> & { totals: TgTotals }> {
  const filter = buildFilterSql(params.filters, COLUMN_MAP);
  const clauses = [...filter.clauses];
  const bound: Record<string, unknown> = { memberId, ...filter.params };
  const search = params.search?.trim();
  if (search) {
    bound.search = `%${escapeLike(search)}%`;
    clauses.push(
      `(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(" OR ")})`,
    );
  }
  const where = clauses.map((c) => ` AND ${c}`).join("");
  const order = buildOrderBy({
    map: COLUMN_MAP,
    sortBy: params.sortBy,
    sortDir: params.sortDir,
    tieBreakers: ["a.StokID1 DESC"],
  });
  const sum = (
    await queryWith<Record<string, unknown>>(
      `SELECT COUNT(*) AS n, SUM(ISNULL(t.TotalItem, 0)) AS i, SUM(ISNULL(t.TotalQty, 0)) AS q ${from(kind, tab)}${where}`,
      bound,
    )
  )[0];
  const total = n(sum?.n);
  const pageSize = Math.min(5000, Math.max(1, params.pageSize || 10));
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, params.page || 1), totalPages);
  const rows = await queryWith<Record<string, unknown>>(
    `SELECT ${select(kind)} ${from(kind, tab)}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    { ...bound, offset: (page - 1) * pageSize, limit: pageSize },
  );
  return {
    rows: rows.map(mapRow),
    total,
    page,
    pageSize,
    totalPages,
    totals: { totalItem: n(sum?.i), totalQty: n(sum?.q) },
  };
}

export async function getTukarGuling(
  memberId: number,
  kind: TgKind,
  tab: TgTab,
  id: number,
): Promise<TukarGuling | undefined> {
  const rows = await queryWith<Record<string, unknown>>(
    `SELECT ${select(kind)} ${from(kind, tab)} AND a.StokID1 = @id`,
    { memberId, id },
  );
  return rows[0] ? mapRow(rows[0]) : undefined;
}

/** tKSM2 / tKSP2 / *_History grid1 (old order StokID2 desc). */
export async function listTukarGulingLines(
  memberId: number,
  kind: TgKind,
  id: number,
): Promise<TgLine[]> {
  const rows = await queryWith<Record<string, unknown>>(
    `SELECT x.StokID2, x.StokID, p.NamaProduk, x.SatKecil, x.Qty
		 FROM dbo.tStok2 x
		 INNER JOIN dbo.tStok1 a ON a.StokID1 = x.StokID1
		 LEFT JOIN dbo.mProduk p ON p.IDProduk = x.IDProduk
		 WHERE ${own(kind)} AND x.StokID1 = @id
		 ORDER BY x.StokID2 DESC`,
    { memberId, id },
  );
  return rows.map((r) => ({
    id: String(r.StokID2),
    produkId: s(r.StokID),
    namaProduk: s(r.NamaProduk),
    satKecil: s(r.SatKecil),
    qty: n(r.Qty),
  }));
}

/* --------------------------------------------------------------------------------------------- */
/* Lookups                                                                                       */
/* --------------------------------------------------------------------------------------------- */

export async function getTgLookups(memberId: number): Promise<TgLookups> {
  const [gudang, divisi, ekspedisi] = await Promise.all([
    queryWith<Record<string, unknown>>(
      `SELECT GudangID, NamaGudang FROM dbo.mGudang WHERE MemberID = @memberId AND StatusAktif = 1 AND TipeGudang LIKE '%-BJ' ORDER BY GudangID`,
      { memberId },
    ),
    queryWith<Record<string, unknown>>(
      `SELECT DivisiID, NamaDivisi FROM dbo.mDivisi WHERE MemberID = @memberId ORDER BY DivisiID`,
      { memberId },
    ),
    queryWith<Record<string, unknown>>(
      `SELECT EkspedisiID, NamaEkspedisi FROM dbo.mEkspedisi WHERE MemberID = @memberId AND StatusAktif = 1 ORDER BY NamaEkspedisi`,
      { memberId },
    ),
  ]);
  return {
    gudang: gudang.map((r) => ({
      value: s(r.GudangID),
      label: `${s(r.GudangID)} — ${s(r.NamaGudang)}`,
    })),
    divisi: divisi.map((r) => ({
      value: s(r.DivisiID),
      label: `${s(r.DivisiID)} -> ${s(r.NamaDivisi)}`,
    })),
    ekspedisi: ekspedisi.map((r) => ({
      value: String(r.EkspedisiID),
      label: s(r.NamaEkspedisi),
    })),
  };
}

const customerRow = (r: Record<string, unknown>): TgCustomer => ({
  customerId: s(r.CustomerID),
  customerName: s(r.CustomerName),
  alamat: s(r.CustomerAddress),
  kontak: s(r.KontakPerson1),
  phone: s(r.Phone),
});

/** ddw_mCustomer: every customer of the member. */
export async function listTgCustomers(memberId: number): Promise<TgCustomer[]> {
  const rows = await queryWith<Record<string, unknown>>(
    `SELECT CustomerID, CustomerName, CustomerAddress, KontakPerson1, Phone FROM dbo.mCustomer WHERE MemberID = @memberId ORDER BY CustomerID`,
    { memberId },
  );
  return rows.map(customerRow);
}

export async function getTgCustomer(
  memberId: number,
  customerId: string,
): Promise<TgCustomer | undefined> {
  const rows = await queryWith<Record<string, unknown>>(
    `SELECT CustomerID, CustomerName, CustomerAddress, KontakPerson1, Phone FROM dbo.mCustomer WHERE MemberID = @memberId AND CustomerID = @customerId`,
    { memberId, customerId },
  );
  return rows[0] ? customerRow(rows[0]) : undefined;
}

/**
 * The products a draft's item may take (ddw_mProduk_by_Divisi: the draft's divisi, active, with a
 * price for the default Tipe Harga R) and the stock left of each in the draft's warehouse
 * (TF_Produk_Gudang_RB from the warehouse's latest opening period, as the old Calculate rule did).
 */
const draftDecl = (
  kind: TgKind,
) => `DECLARE @div varchar(25), @gudang varchar(25);
	SELECT @div = DivisiID, @gudang = ${KIND[kind].gudang} FROM dbo.tStok1 a WHERE a.StokID1 = @id AND ${own(kind)} AND a.StatusProses = 0;`;
const ELIGIBLE = `p.MemberID = @memberId AND p.DivisiID = @div AND p.StatusAktif = 1
	AND EXISTS (SELECT 1 FROM dbo.mProdukTipeHarga h WHERE h.IDProduk = p.IDProduk AND h.TipeHarga = 'R')`;

export async function listTgProduk(
  memberId: number,
  kind: TgKind,
  id: number,
): Promise<TgProduk[]> {
  const rows = await queryWith<Record<string, unknown>>(
    `${draftDecl(kind)}
		 DECLARE @periode datetime = ISNULL((SELECT MAX(Periode) FROM dbo.mProduk_AwalGudang WHERE MemberID = @memberId AND GudangID = @gudang), '2024-01-01');
		 SELECT p.IDProduk, p.ProdukID, p.NamaProduk, p.SatKecil, ISNULL(t.xQtyAkhir, 0) AS StokAkhir
		 FROM dbo.mProduk p
		 LEFT JOIN dbo.TF_Produk_Gudang_RB(@memberId, @gudang, @periode) t ON t.IDProduk = p.IDProduk
		 WHERE ${ELIGIBLE}
		 ORDER BY p.PrinsipalID, p.ProdukID`,
    { memberId, id },
  );
  return rows.map((r) => ({
    idProduk: String(r.IDProduk),
    produkId: s(r.ProdukID),
    namaProduk: s(r.NamaProduk),
    satKecil: s(r.SatKecil),
    stokAkhir: n(r.StokAkhir),
  }));
}

/* --------------------------------------------------------------------------------------------- */
/* Drafts                                                                                        */
/* --------------------------------------------------------------------------------------------- */

export interface TgEdit {
  orderReff: string;
  customerId: string;
  /** Keluar only: the address / contact copied from the customer, and the courier. */
  alamat: string;
  cp1: string;
  noHp: string;
  ekspedisiId: number | null;
  keterangan: string;
}

export interface TgNew extends TgEdit {
  tgl: string;
  divisiId: string;
  gudangId: string;
}

/** createForm1 with the New / Insert rules: a '-' draft, the member as its own branch. */
export async function insertTukarGuling(
  memberId: number,
  kind: TgKind,
  m: TgNew,
  actor: string,
): Promise<string> {
  const k = KIND[kind];
  const rows = await queryWith<{ id: number }>(
    `DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.tStok1 (JenisDokumen, JenisTransaksi, OrderID, Tgl, OrderReff, MemberID, DivisiID, CustomerID, ${k.gudang}, ${k.cabang},
		                         EkspedisiID, Keterangan, StatusOrder, StatusProses, Alamat, CP1, NoHP, UserCreate, DateCreate, UserEdit, DateEdit)
		 OUTPUT INSERTED.StokID1 INTO @out
		 VALUES ('${k.doc}', ${transSql(kind)}, '-', @tgl, @orderReff, @memberId, @divisiId, @customerId, @gudangId, @memberId,
		         @ekspedisiId, @keterangan, 'MANUAL', 0, @alamat, @cp1, @noHp, @actor, GETDATE(), @actor, GETDATE());
		 SELECT id FROM @out;`,
    {
      memberId,
      actor,
      ...m,
      ...(kind !== "keluar"
        ? { alamat: null, cp1: null, noHp: null, ekspedisiId: null }
        : {}),
      ...(isKoreksi(kind) ? { customerId: null } : {}),
    },
  );
  return String(rows[0].id);
}

/** editForm1: Reff, Customer (+ Ekspedisi on keluar) and Keterangan; the date, divisi and warehouse were static there. */
export async function updateTukarGuling(
  memberId: number,
  kind: TgKind,
  id: number,
  m: TgEdit,
  actor: string,
): Promise<boolean> {
  const extra =
    kind === "keluar"
      ? `, Alamat = @alamat, CP1 = @cp1, NoHP = @noHp, EkspedisiID = @ekspedisiId`
      : "";
  const cust = isKoreksi(kind) ? "" : " CustomerID = @customerId,";
  const rows = await queryWith<{ n: number }>(
    `UPDATE a SET OrderReff = @orderReff,${cust} Keterangan = @keterangan${extra}, UserEdit = @actor, DateEdit = GETDATE()
		 FROM dbo.tStok1 a WHERE a.StokID1 = @id AND ${own(kind)} AND a.StatusProses = 0;
		 SELECT @@ROWCOUNT AS n;`,
    { memberId, id, actor, ...m },
  );
  return n(rows[0]?.n) > 0;
}

/** Delete a draft with its items (the old grid's Delete left the items to the foreign key). */
export async function deleteTukarGuling(
  memberId: number,
  kind: TgKind,
  id: number,
): Promise<boolean> {
  return runTx(async (tx) => {
    const req = () =>
      new sql.Request(tx)
        .input("memberId", sql.Int, memberId)
        .input("id", sql.BigInt, id);
    const head = await req().query(
      `SELECT 1 AS ok FROM dbo.tStok1 a WITH (UPDLOCK) WHERE a.StokID1 = @id AND ${own(kind)} AND a.StatusProses = 0`,
    );
    if (head.recordset.length === 0) return false;
    await req().query(`DELETE FROM dbo.tStok2 WHERE StokID1 = @id`);
    const r = await req().query(
      `DELETE FROM dbo.tStok1 WHERE StokID1 = @id AND MemberID = @memberId AND StatusProses = 0`,
    );
    return (r.rowsAffected[0] ?? 0) > 0;
  });
}

/**
 * tKSM2 / tKSP2 createForm1 with their New and Calculate rules: Qty (Kecil) only, in the draft's
 * warehouse, TipeTrans '-' (keluar) / '+' (masuk). The lookup copied the product's units and its
 * HargaJualBesar, and Calculate derived the rest: Harga Kecil = Harga Besar / Isi Besar, Kotor =
 * Qty × Harga Kecil, no discount, Netto = Kotor.
 */
export async function addTukarGulingLine(
  memberId: number,
  kind: TgKind,
  id: number,
  idProduk: number,
  qty: number,
  actor: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return runTx(async (tx) => {
    const req = () =>
      new sql.Request(tx)
        .input("memberId", sql.Int, memberId)
        .input("id", sql.BigInt, id);
    const head = await req().query(
      `SELECT a.StokID1 FROM dbo.tStok1 a WITH (UPDLOCK) WHERE a.StokID1 = @id AND ${own(kind)} AND a.StatusProses = 0`,
    );
    if (head.recordset.length === 0)
      return {
        ok: false,
        error: `${TG_KIND[kind].noun} tidak ditemukan atau sudah diproses.`,
      };
    const r = await req()
      .input("idProduk", sql.BigInt, idProduk)
      .input("qty", sql.Decimal(14, 2), qty)
      .input("actor", sql.VarChar(50), actor)
      .query(
        `${draftDecl(kind)}
				 INSERT INTO dbo.tStok2 (StokID1, MemberID, GudangID, StokID, IDProduk, Qty, Hrg, Pot, Kotor, Netto, Qty1, Qty2, Qty3,
				                         IsiSedang, IsiBesar, SatKecil, SatSedang, SatBesar, HrgKecil, HrgSedang, HrgBesar,
				                         Pot1, Pot2, Pot1_Netto, Pot2_Netto, TipeTrans, Link_PurchaseOrderID2, UserCreate, UserEdit, DateCreate, DateEdit)
				 SELECT @id, @memberId, @gudang, p.ProdukID, p.IDProduk, @qty, c.HrgKecil, 0, ROUND(@qty * c.HrgKecil, 2), ROUND(@qty * c.HrgKecil, 2), 0, 0, @qty,
				        c.IsiSedang, c.IsiBesar, p.SatKecil, p.SatSedang, p.SatBesar, c.HrgKecil, ROUND(c.HrgKecil * c.IsiSedang, 2), c.HrgBesar,
				        0, 0, 'N', 'N', '${KIND[kind].tipe}', 0, @actor, @actor, GETDATE(), GETDATE()
				 FROM dbo.mProduk p
				 CROSS APPLY (SELECT ISNULL(NULLIF(p.IsiBesar, 0), 1) AS IsiBesar, ISNULL(NULLIF(p.IsiSedang, 0), 1) AS IsiSedang,
				                     ISNULL(p.HargaJualBesar, 0) AS HrgBesar,
				                     ROUND(ISNULL(p.HargaJualBesar, 0) / ISNULL(NULLIF(p.IsiBesar, 0), 1), 2) AS HrgKecil) c
				 WHERE ${ELIGIBLE} AND p.IDProduk = @idProduk;
				 SELECT @@ROWCOUNT AS n;`,
      );
    if (n(r.recordset[0]?.n) !== 1)
      return {
        ok: false,
        error: `Produk tidak ditemukan di divisi ${TG_KIND[kind].noun.toLowerCase()} ini.`,
      };
    return { ok: true };
  });
}

export async function deleteTukarGulingLine(
  memberId: number,
  kind: TgKind,
  id: number,
  lineId: number,
): Promise<boolean> {
  const rows = await queryWith<{ n: number }>(
    `DELETE x FROM dbo.tStok2 x INNER JOIN dbo.tStok1 a ON a.StokID1 = x.StokID1
		 WHERE ${own(kind)} AND a.StatusProses = 0 AND a.StokID1 = @id AND x.StokID2 = @lineId;
		 SELECT @@ROWCOUNT AS n;`,
    { memberId, id, lineId },
  );
  return n(rows[0]?.n) > 0;
}

/* --------------------------------------------------------------------------------------------- */
/* Approved Dokumen                                                                              */
/* --------------------------------------------------------------------------------------------- */

/**
 * sp_Approved_KSM_TGK / sp_Approved_KSP_TGM: refuses a draft without items; numbers it
 * <Initial>/yyMM/TGK|TGM/nnnn (per month of the document's date, the member's MAX + 1, read here
 * under a lock) unless it has a number already, and marks it and its items processed.
 */
export async function prosesTukarGuling(
  memberId: number,
  kind: TgKind,
  id: number,
  actor: string,
): Promise<{ ok: true; orderId: string } | { ok: false; error: string }> {
  return runTx(async (tx) => {
    const req = () =>
      new sql.Request(tx)
        .input("memberId", sql.Int, memberId)
        .input("id", sql.BigInt, id)
        .input("actor", sql.VarChar(50), actor);
    const head = (
      await req().query(
        `SELECT a.OrderID, m.InitialMember, (SELECT COUNT(*) FROM dbo.tStok2 x WHERE x.StokID1 = a.StokID1) AS Lines
				 FROM dbo.tStok1 a WITH (UPDLOCK) LEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID
				 WHERE a.StokID1 = @id AND ${own(kind)} AND a.StatusProses = 0`,
      )
    ).recordset[0] as Record<string, unknown> | undefined;
    if (!head)
      return {
        ok: false,
        error: `${TG_KIND[kind].noun} tidak ditemukan atau sudah diproses.`,
      };
    const lines = n(head.Lines);
    if (lines <= 0)
      return {
        ok: false,
        error: "Gagal Proses disebabkan detail item belum ada, periksa kembali",
      };
    const numbered = s(head.OrderID) !== "" && s(head.OrderID) !== "-";
    const initial = s(head.InitialMember);
    if (!numbered && !initial)
      return {
        ok: false,
        error: "Initial Member belum diisi, nomor dokumen tidak bisa dibuat.",
      };

    const r = await req()
      .input("initial", sql.VarChar(4), initial)
      .input("lines", sql.Int, lines)
      .query(
        `DECLARE @no varchar(25) = (SELECT OrderID FROM dbo.tStok1 WHERE StokID1 = @id);
				 IF ISNULL(LTRIM(RTRIM(@no)), '-') IN ('-', '')
				 BEGIN
				     DECLARE @key varchar(25) = @initial + '/' + FORMAT((SELECT Tgl FROM dbo.tStok1 WHERE StokID1 = @id), 'yyMM') + '/${KIND[kind].key}/';
				     DECLARE @max varchar(25) = ISNULL((SELECT MAX(OrderID) FROM dbo.tStok1 WITH (UPDLOCK, HOLDLOCK)
				                                        WHERE MemberID = @memberId AND LEFT(OrderID, LEN(@key)) = @key), @key + '0000');
				     SET @no = @key + RIGHT(FORMAT(CONVERT(int, RIGHT(@max, 4)) + 1000001, '00000000'), 4);
				 END
				 DECLARE @now datetime = GETDATE();
				 UPDATE dbo.tStok1 SET OrderID = @no, StatusProses = 1, UserDelete = @actor, DateDelete = @now WHERE StokID1 = @id AND StatusProses = 0;
				 IF @@ROWCOUNT <> 1 THROW 50001, 'tukar guling: header not updated', 1;
				 UPDATE dbo.tStok2 SET StatusProses = 1, UserDelete = @actor, DateDelete = @now WHERE StokID1 = @id;
				 IF @@ROWCOUNT <> @lines THROW 50002, 'tukar guling: detail count mismatch', 1;
				 SELECT @no AS no;`,
      );
    return { ok: true, orderId: s((r.recordset[0] as { no: string }).no) };
  });
}

/* --------------------------------------------------------------------------------------------- */
/* Print                                                                                         */
/* --------------------------------------------------------------------------------------------- */

/**
 * sp_rpt_inv_form_TukarGulingKeluar / _Masuk for an approved exchange. Keluar prints the address
 * and contact copied onto the document, Masuk the customer's own (as the two SPs do). Items in
 * StokID2 order (the SPs have no ORDER BY; the report no sort).
 */
export async function getTukarGulingCetak(
  memberId: number,
  kind: TgKind,
  id: number,
): Promise<TgCetak | undefined> {
  if (!TG_KIND[kind].sj) return undefined;
  const head = await getTukarGuling(memberId, kind, "history", id);
  if (!head) return undefined;
  const lines = await queryWith<Record<string, unknown>>(
    `SELECT p.ProdukID, p.NamaProduk, x.Qty FROM dbo.tStok2 x LEFT JOIN dbo.mProduk p ON p.IDProduk = x.IDProduk WHERE x.StokID1 = @id ORDER BY x.StokID2`,
    { id },
  );
  const cust =
    kind === "masuk" && head.customerId
      ? await getTgCustomer(memberId, head.customerId)
      : undefined;
  return {
    orderId: head.orderId,
    orderReff: head.orderReff,
    customerName: head.customerName,
    alamat: kind === "masuk" ? (cust?.alamat ?? "") : head.alamat,
    kontak: kind === "masuk" ? (cust?.kontak ?? "") : head.cp1,
    phone: kind === "masuk" ? (cust?.phone ?? "") : head.noHp,
    namaEkspedisi: head.namaEkspedisi,
    keterangan: head.keterangan,
    lines: lines.map((r) => ({
      produkId: s(r.ProdukID),
      namaProduk: s(r.NamaProduk),
      qty: n(r.Qty),
    })),
  };
}
