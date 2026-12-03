/**
 * Tukar Guling (COT Inventory28 / Inventory29: tKSM_TG0 → tKSM_TGK1 / tKSP_TGM1, their tKSM2 /
 * tKSP2 items and the _History grids). An exchange is a stock correction in `dbo.tStok1` /
 * `dbo.tStok2`:
 *   keluar  '53-KOREKSI' / 'KSM-TGK' — goods out of a warehouse to a customer (TipeTrans '-')
 *   masuk   '03-KOREKSI' / 'KSP-TGM' — goods back in from a customer (TipeTrans '+')
 * Drafts (StatusProses 0) are editable; "Approved Dokumen" (sp_Approved_KSM_TGK /
 * sp_Approved_KSP_TGM) numbers them <Initial>/yyMM/TGK|TGM/nnnn and moves them to History, where
 * the form (rpt_inv_form_TukarGulingKeluar / _Masuk, "SURAT JALAN OUT / IN") is printed.
 *
 * Koreksi Stok (−) / (+) (Inventory22 / Inventory23: tKSM0 → tKSM1 / tKSP1, the same tKSM2 /
 * tKSP2 items, sp_Approved_KSM / sp_Approved_KSP) are the same records without a customer or
 * courier and with JenisTransaksi NULL: '53-KOREKSI' out of a warehouse, '03-KOREKSI' into one,
 * numbered KSM / KSP. They have no printed form.
 */

export type TgKind = "keluar" | "masuk" | "minus" | "plus";
export type TgTab = "draft" | "history";

export interface TgKindMeta {
  title: string;
  path: string;
  /** The number's key, <Initial>/yyMM/<prefix>/nnnn. */
  prefix: string;
  /** The printed form's title, or null when the kind has none. */
  sj: string | null;
  /** Goods leave the warehouse (TipeTrans '-'). */
  out: boolean;
  /** The document names a customer (tukar guling); koreksi has none. */
  customer: boolean;
  /** "Tukar guling" / "Koreksi stok", for messages. */
  noun: string;
  reffLabel: string;
  /** The warehouse on the form / in the grid. */
  gudangLabel: string;
  gudangCol: string;
}

export const TG_KIND: Record<TgKind, TgKindMeta> = {
  keluar: {
    title: "Tukar Guling Keluar",
    path: "/inventory/tukar-guling-keluar",
    prefix: "TGK",
    sj: "SURAT JALAN OUT",
    out: true,
    customer: true,
    noun: "Tukar guling",
    reffLabel: "Reff. Tukar Guling#",
    gudangLabel: "Dari Gudang",
    gudangCol: "Gudang Keluar",
  },
  masuk: {
    title: "Tukar Guling Masuk",
    path: "/inventory/tukar-guling-masuk",
    prefix: "TGM",
    sj: "SURAT JALAN IN",
    out: false,
    customer: true,
    noun: "Tukar guling",
    reffLabel: "Reff. Tukar Guling#",
    gudangLabel: "Untuk Gudang",
    gudangCol: "Nama Gudang",
  },
  minus: {
    title: "Koreksi Stok (-)",
    path: "/inventory/koreksi-minus",
    prefix: "KSM",
    sj: null,
    out: true,
    customer: false,
    noun: "Koreksi stok",
    reffLabel: "Reff.Koreksi #",
    gudangLabel: "Gudang Koreksi",
    gudangCol: "Nama Gudang Asal",
  },
  plus: {
    title: "Koreksi Stok (+)",
    path: "/inventory/koreksi-plus",
    prefix: "KSP",
    sj: null,
    out: false,
    customer: false,
    noun: "Koreksi stok",
    reffLabel: "Reff.Koreksi #",
    gudangLabel: "Gudang Koreksi",
    gudangCol: "Gudang Koreksi",
  },
};

export interface TukarGuling {
  /** StokID1. */
  id: string;
  /** '-' until approved, then the TGK / TGM number. */
  orderId: string;
  /** yyyy-MM-dd */
  tgl: string;
  orderReff: string;
  divisiId: string;
  namaDivisi: string;
  customerId: string;
  customerName: string;
  /** Keluar: the copy of the customer's address / contact made on the form. */
  alamat: string;
  cp1: string;
  noHp: string;
  /** The warehouse the goods leave (keluar) or enter (masuk). */
  gudangId: string;
  namaGudang: string;
  ekspedisiId: string;
  namaEkspedisi: string;
  keterangan: string;
  /** DateDelete, "yyyy-MM-dd HH:mm", once approved. */
  tglProses: string;
  totalItem: number;
  totalQty: number;
}

export type TgTotals = { totalItem: number; totalQty: number };

export interface TgLine {
  /** StokID2. */
  id: string;
  produkId: string;
  namaProduk: string;
  satKecil: string;
  qty: number;
}

export interface Option {
  value: string;
  label: string;
}

export interface TgLookups {
  /** ddw_gudang_bj: the member's active finished-goods warehouses. */
  gudang: Option[];
  /** ddw_mDivisi. */
  divisi: Option[];
  /** ddw_mEkspedisi (keluar only). */
  ekspedisi: Option[];
}

/** ddw_mCustomer (a type alias, so it fits the lookup picker's rows). */
export type TgCustomer = {
  customerId: string;
  customerName: string;
  alamat: string;
  kontak: string;
  phone: string;
};

/** ddw_mProduk_by_Divisi, with the stock left in the draft's warehouse (the old Stok Akhir). */
export interface TgProduk {
  idProduk: string;
  produkId: string;
  namaProduk: string;
  satKecil: string;
  stokAkhir: number;
}

/** sp_rpt_inv_form_TukarGulingKeluar / _Masuk for one approved exchange. */
export interface TgCetak {
  orderId: string;
  orderReff: string;
  customerName: string;
  alamat: string;
  kontak: string;
  phone: string;
  namaEkspedisi: string;
  keterangan: string;
  lines: { produkId: string; namaProduk: string; qty: number }[];
}
