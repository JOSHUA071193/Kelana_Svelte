# KELANA ERP System (SvelteKit)

Pengganti aplikasi Code On Time **KELANA / Jaya Kelana Abadi**
(source lama: `D:\PowerGen\DEV_2024_05_17\KELANA`), dibangun di atas kerangka Svelte-PNU:
SvelteKit 2 + Svelte 5 + Tailwind 4 + bits-ui, SQL Server lewat `mssql`, deploy ke IIS (adapter-node).

Database tetap **KELANA** yang dipakai aplikasi lama, jadi kedua aplikasi bisa jalan berdampingan
selama migrasi. Aplikasi ini hanya membuat tabel miliknya sendiri (`App_*`).

## Setup pertama kali

1. `npm install`
2. Isi `DB_PASSWORD` di `.env` (server/DB/user sudah diisi sesuai web.config COT).
3. Cek koneksi: `npm run db:check`
4. Buat tabel aplikasi (`App_Modul`, `App_SubModul`, `App_Divisi`, `App_User`, …): `npm run db:schema`
5. Isi katalog menu dari `src/lib/config/menu-catalog.json`: `npm run db:seed-menu`
6. Template menu per divisi: `npm run db:seed-divisi-menu`
7. Migrasi user dari COT (`aspnet_Users`/`aspnet_Membership`, password lama tetap berlaku):
   `npm run db:migrate-users` (dry run) lalu `npm run db:migrate-users -- --apply`
8. `npm run dev`

## Cara migrasi satu halaman COT

Semua menu COT sudah ada di `menu-catalog.json` (kolom `cot` = halaman `.aspx` lama). Menu yang
belum dibangun membuka halaman placeholder "Belum dimigrasi" (`src/routes/(app)/[...rest]`).
Untuk memigrasi satu menu:

1. Baca controller COT-nya di `MyTrading/controllers/*.xml` (query, field, lookup, business rule)
   dan stored procedure terkait di DB KELANA.
2. Buat `src/lib/server/repositories/<nama>.ts` (query) dan `services/<nama>.ts` (validasi/aturan).
3. Buat route di path yang sama dengan katalog, mis. `src/routes/(app)/sales/so/` — route asli
   otomatis menggantikan placeholder.
4. `npm run check`, uji di browser, bandingkan angka dengan aplikasi lama.

**Generate Sales Order** (Sales › Transaksi › Sales Order, `/sales/so/generate`, Sales211, `tSalesOrder1/2`): tab Sales Order (draft milik user, StatusProses 0)
dan History (StatusProses 9), Detail Item di bawah grid. Form SO: Analisa (Status Order, Divisi, Salesman, Customer dari
MasterList salesman, Gudang BAIK-BJ) + Order (Tanggal, Reff, PPN 11, % Pot, Keterangan), lalu Detail item (produk divisi
dengan harga Tipe Harga customer, Qty, Pot 1–5 berjenjang Bruto/Netto — rumus `computeLine` sama dengan Calculate COT,
Saldo Gudang dari `TF_Produk_Gudang_RB`). Proses Generate Surat Jalan = `sp_Approved_SalesOrder` (nomor
`<Initial>/yyMM/MSO/nnnn` di bawah lock, StatusProses 1). Menu Sales Order (Sales210) di COT hanya folder.

**Monitoring Proses Sales Order** (Sales › Transaksi › Sales Order, `/sales/so/monitoring`, Sales219, `tSalesOrderMonitoring1/2`): SO yang tertahan di proses Surat Jalan (StatusProses 2–7: Stok N/A, Kredit Limit, Due Date, Gagal Proses) milik semua user di member. Klik baris → Detail item (dengan Status Proses per item: Stok N/A / OK / Lost Order); klik kanan → Review (popup read-only Analisa / Order / Detail), Reproses Surat Jalan (logika `sp_Approved_SalesOrder` yang sama dengan Proses di Generate SO; nomor SO yang sudah ada dipertahankan; ditolak bila semua item Lost Order) atau Lost Order. Tombol Lost Order di COT tidak punya SQL; artinya diambil dari `sp_autoproses_salesorder_suratjalan`: StatusProses 8 di header = SO hilang (keluar dari monitoring, tidak dibuat SJ), di item = item tidak ikut SJ (klik kanan item → Lost Order / Batalkan Lost Order, kembali ke 0 = dicek ulang stoknya). "Edit Qty Order" di COT juga tanpa SQL, jadi belum dibuat.

**Faktur Penjualan** (Sales › Transaksi, `/sales/faktur`, Sales213, `tFakturSales1/2`): daftar faktur read-only (`tAR_TRANS` TipeTrans 02, query `sp_retrieve_fakturpenjualan`: hanya faktur yang punya Sales Order) pada rentang tanggal. Get Data memilih rentang dan menyimpannya di `aspnet_Users_Parameters` (TglStart/TglEnd) seperti COT; tanpa `?dari=&sampai=` dipakai rentang tersimpan, atau bulan berjalan. Total kolom dihitung atas semua baris, Export lewat `/sales/faktur/export`. 10 baris per halaman; klik kanan / klik dua kali → popup Detail item (`tAR_TRANS_Detail`).

**Kwitansi Penjualan** (Sales › Transaksi, `/sales/kwitansi`, Sales220, `tKwitansi1/2`): tiga tab. *Kwitansi - Uang Muka* dan *Kwitansi - Tagihan Piutang* berisi draft (StatusProses 0): Tambah / Edit / Delete / Proses. Uang Muka memilih uang muka customer (`tAR_TRANS` TipeTrans 01); Tagihan setelah disimpan tetap terbuka untuk menambah invoice (`sp_kwitansi_daftar`: faktur customer yang belum masuk kwitansi mana pun, nilai boleh dikurangi untuk bayar sebagian). Proses = `sp_kwitansi_proses`: nomor `nnn/<Initial>/KWT/<bulan romawi>/<tahun>`, Tagihan wajib punya total > 0, Uang Muka mendapat satu baris invoice. *Cetak Kwitansi* (StatusProses 1): Lihat Data dan Cetak Form 1 (dengan NPWP & rekening bank) / Form 2 di `/sales/kwitansi/cetak/<id>?form=` (halaman cetak A4 di luar layout app, data `sp_rpt_kwi_cetak`: tanggal & terbilang dari `uf_tanggal_indo` / `uf_terbilang`). COT menulis MemberID 1 dan join customer tanpa member; di sini semuanya per member.

**Retur Penjualan** (Sales › Transaksi, `/sales/retur`, Sales214, `tSalesRetur1/2`): retur = baris `tSJ1` StatusKembali R dengan item di `tSJ2` (TipeTrans +, masuk gudang RETUR-BJ; stok dihitung trigger tSJ2). Tab Retur Penjualan (draft): Tambah (Divisi, Salesman, Customer, Sales Order customer yang sudah selesai → Order Reff & Curr), Edit (Tanggal/PPN/Pot/Keterangan), Delete, item (Qty Besar + Kecil, Pot 1–5 Netto/Bruto, `computeRetur`), dan Proses Approved Dokumen (`sp_Approved_SalesRetur`: nomor `<Initial>/yyMM/RTS/nnnn`, faktur retur `tAR_TRANS` TipeTrans 52 `…/FKR/nnnn` + `tAR_TRANS_Detail`, jatuh tempo + UmurFaktur customer). Tab History: popup detail. Catatan: SP COT tidak mengisi `tAR_TRANS_Detail.IDProduk` (NOT NULL) sehingga gagal; di sini diisi dari tSJ2.

**Generate Uang Muka Penjualan** (Sales › Transaksi, `/sales/uang-muka`, Sales216, `tAR_UM1`): uang muka = satu baris `tAR_TRANS` TipeTrans 01, StatusDP 1, untuk Sales Order KONTRAK (StatusProses ≥ 1, belum selesai). Tab Uang Muka Penjualan (draft): Tambah (Tanggal, Jth Tempo, Customer, Link Sales Order → Order Reff, Bukti Reff, Curr, PPN), Total Kotor → PPN = round(Kotor × %PPN), Netto = Kotor + PPN; Edit; Delete; Approved Dokumen (`sp_Approved_ARUM`: nomor `<Initial>/yyMM/UMP/nnnn`, ditolak bila Total Kotor 0). Tab History: Lihat Data dan Refresh. Kwitansi › Uang Muka memakai data ini.

**Aktivitas Harian** (`/sales/aktivitas-harian`, Sales217) dan **Aktivitas Harian Salesman** (`/sales/aktivitas-salesman`, Sales218): satu implementasi (`$lib/server/aktivitas-route.ts`, `aktivitas-page.svelte`) atas `tAktivitasHarian`. Daftar = aktivitas member yang di-entry user sendiri dan belum diproses; Tambah / Edit (Tgl, Salesman, Customer, Judul huruf besar, Deskripsi, Berkas), Lihat Berkas (gambar tampil sebagai thumbnail/popup), Proses (StatusProses 1), Delete, Export. Di halaman Salesman, salesman = salesman yang di-link ke login (aspnet_Users.SalesmanID); tanpa link tidak bisa menyimpan. Berkas disimpan di `DOC_FILES_DIR/AktivitasHarian/<LineID>.<ext>` (maks 10 MB; produksi perlu `BODY_SIZE_LIMIT`, lihat DEPLOY.md).

**PO Pink / Permintaan Impor Barang** (Sales › Transaksi, `/sales/po-pink`, Sales221, `tPraPurchaseOrder1/2`): tab PO Pink (draft): Tambah (Tanggal, Jenis P.O. Stok/Sales, Prinsipal, Customer), Edit (Tanggal, Customer), Delete, barang (produk prinsipal dengan stok Gudang Utama G01; PO-Stok: Qty diisi; PO-Sales: Qty Sales diisi → Qty P.O. Putih = min(stok, Qty Sales), Qty P.O. Pink = sisanya, `computePink`), Proses (`sp_Approved_PO_Pink`: nomor `<Initial>/<yyyy>/<KodePO prinsipal>/nnnn`). Tab Cetak PO Pink: Lihat Detail, Cetak PO Pink / PO Putih (halaman A4 `/sales/po-pink/cetak/<id>?jenis=pink|putih`, data `sp_rpt_sales_CetakPO_Pink`), Batal (`sp_utilities_PraPO_Cancel`: ditolak bila sudah ada PO di Purchase). Beda dari COT: lookup produk tidak lagi difilter divisi dari aspnet_Users_Parameters (PO Pink tidak punya divisi), stok minus dihitung 0, dan Proses ditolak bila belum ada barang.

## Modul (dari Web.Sitemap COT)

| Modul | Menu | Sudah dibangun |
|---|---|---|
| Sales | 24 | Master: Barang, Customer, Salesman & Teknisi, Link Salesman, MasterList Customer-Salesman, Group Barang & Divisi, Supervisor, Area, Tipe Harga, Segment/Tipe/Group; Transaksi: Generate Sales Order, Monitoring Proses Sales Order, Faktur Penjualan, Kwitansi Penjualan, Retur Penjualan, Generate Uang Muka, Aktivitas Harian (+ Salesman), PO Pink |
| Purchase | 11 | Master: Prinsipal (sama dengan Inventory), Supplier, Barang |
| Inventory | 19 | Master: Gudang, Prinsipal, Ekspedisi |
| Piutang (AR) | 12 | – |
| Hutang (AP) | 12 | – |
| General Ledger | 19 | Master: Cost Center, Cash Flow, Mata Uang |

### Master sederhana (generik)

Tabel lookup COT yang bentuknya sama (kode + nama + aktif + kolom audit, per Member) tidak
ditulis satu-satu: definisinya ada di `src/lib/server/master/defs.ts`, dan grid/form-nya satu
komponen (`$lib/components/master/master-page.svelte`). Menambah master baru = tambah satu entri
di `MASTER_PAGES` + route dua baris (`masterRoute('/path')`).

Data dibatasi ke Member user (`aspnet_Users.MemberID`), sama seperti `UserLogin_Member` di COT.
Halaman dengan beberapa tabel menampilkan semuanya sekaligus seperti COT (`layout: 'columns'`
berdampingan / `'rows'` bertumpuk); tiap grid punya prefix URL sendiri (`divisi_page`, …).

DB lama tidak punya foreign key, jadi hapus permanen dijaga `usedBy` di definisi: kode yang
masih dipakai tabel lain ditolak (mis. Divisi CAMPURAN dipakai 771 barang, 90 SO, …). COT
sendiri mengizinkan hapus itu — dan barangnya akan hilang dari grid Barang.

**Barang** (`mProduk`, TipeBarang BJ) punya modul sendiri (`repositories/barang.ts`,
`barang-route.ts`, `$lib/components/barang`): satu tabel untuk tiga menu, seperti `mBarang0` di
COT — Purchase (lengkap, termasuk harga beli), Sales (tanpa harga beli; tidak dikirim ke
browser), Inventory (tanpa tambah, hanya Barcode & Keterangan). Harga Jual PPN = List Price ×
(1 + `mMember.PPN`/100) bila Kena PPN, dihitung di server. Tidak ada hapus — dinonaktifkan,
karena barang dirujuk SO/SJ/PO/stok.

**Customer** (`mCustomer`, Sales › Customer, COT `mCustomerSales0`): modul sendiri
(`repositories/customers.ts`, `customer-route.ts`, `$lib/components/customer`). Form 6 bagian
seperti COT, ID otomatis `CUST0`+nomor, isian awal sesuai aturan `New` COT, email huruf kecil.
Hapus = nonaktifkan. Klik baris → Kontak Person (tambah/edit/non aktif), Kredit Limit per Prinsipal (edit
nominal), Log (tambah/edit; hapus khusus admin) dan "Pindah Salesman" (customer tanpa salesman
ikut dibuatkan barisnya), plus tab **Berkas - Call** (COT `ReportMobile_04`, `tAbsen3`): berkas yang dikirim
aplikasi mobile saat kunjungan, baca saja; gambar tampil sebagai thumbnail, PDF di popup. File dibaca dari
`MOBILE_FILES_DIR` (folder share `Kelana_Doc`, lihat DEPLOY.md).

Field master bisa berupa pilihan dari master lain (`lookup`, mis. Divisi & Supervisor di Salesman — grid
menampilkan namanya), PIN (`password`: tidak pernah dikirim ke browser, kosong saat edit = tetap),
dan isian yang disembunyikan saat tambah (`createForm: false`, memakai nilai awal aturan `New` COT).

**Link Salesman dari User** (Sales120): user ber-role Sales di `aspnet_Users`, link ditulis ke
`aspnet_Users.SalesmanID` — tempat yang dibaca COT dan daftar "Pindah Salesman".

**MasterList Customer - Salesman** (Sales118): Divisi → Salesman → customer (`mCustomerBySalesman`),
"+ CustomerList" (centang banyak sekaligus), Trans Mapping Cust, dan Delete.

Purchase › Master › Supplier (`mSupplier`, COT Purchase111): grid + form popup General / Pajak / Others,
bagian Pembayaran tampil bila BANK dan Ekspedisi bila EKSPEDISI (seperti COT). Supplier# diketik sendiri
(huruf besar, unik per member). Hapus = nonaktifkan, karena dipakai barang, PO, stok dan hutang.

**Kredit Limit - Prinsipal** (Sales117, `mCustomerKreditLimit`): daftar prinsipal aktif + total KL; klik kanan →
View Kredit Limit (popup per customer, Edit KL Rp.) dan Refresh Kredit Limit (tambah baris 0 untuk customer
aktif yang belum punya, seperti sp_generate_customer_kreditlimit).

**Rencana Kunjungan Salesman** (Sales119, `mSalesmanKunjungan`, hari 2=Senin … 7=Sabtu): daftar salesman dengan
jumlah kunjungan per hari; klik kanan → View (popup per hari, Delete) dan + Hari Senin … Sabtu (centang customer
dari MasterList salesman, Proses Rencana). Di COT menu ini disembunyikan (roles "xxx").

**Daftar Perkiraan** (GL › Master, Master3, `mAccount` tipe GL): grid + form popup (Tambah / Edit / Duplicate /
Nonaktifkan). No.Seri tampil & wajib untuk KAS/BANK posting, selalu 4 karakter; Perkiraan Posting hanya diset saat
tambah. Tipe Account dari `view_GL_TipeAccount` disimpan persis (sebagian berawalan spasi); 46 akun DEMO memakai
tipe yang tidak ada di master dan tetap bisa disimpan apa adanya.

**Saldo Awal GL** (SaldoAwal_GL, `GLBalance`, Periode = Januari tahun terpilih): pilih tahun, Retrieve (tahun
2021–2050) membuat baris saldo 0 untuk perkiraan GL posting aktif yang belum ada (`sp_generate_saldoawal_gl`, dibuat
aman dari baris dobel karena tabel tanpa primary key), Edit Saldo Awal (boleh minus) dan Rate RP untuk non-RP;
Saldo Awal Rp = Saldo Awal × Rate. Saldo Awal AR / AP di COT kosong (hanya pohon menu), jadi tetap placeholder.

**Tipe Harga Jual** sekarang juga punya Daftar Prinsipal (mTipeHarga2): pilih Tipe Harga, klik kanan prinsipal →
Edit Harga Barang (`mProdukTipeHarga`): barang prinsipal yang belum punya harga untuk tipe itu dibuatkan baris harga 0
(seperti COT), lalu Harga Kecil per barang bisa diedit. Baris dicocokkan lewat IDProduk (kunci tabel), bukan ProdukID.

**AR › Daftar Customer** (Master1) dan **AP › Daftar Supplier** (Master2), `mAccount` tipe AR / AP — satu komponen
(`ledger-account-page`, `ledger-route`): hanya untuk dilihat seperti COT (Tambah/Edit/Hapus di COT
disembunyikan), View per baris, dan Sinchronisasi Data = `sp_check_mSupplier` (tambah akun AP untuk supplier baru,
salin nama/alamat/kota/telp/fax/NPWP/status dari Purchase › Supplier) / `sp_check_mCustomer` (dari Sales › Customer,
termasuk alamat pajak).

Inti yang sudah jalan: login, sidebar menu dari DB + hak akses per user, Manajemen User,
Divisi (+ template menu), Modul & Sub Modul, profil, tema, chat, PWA.

Branding: logo & ikon PWA/favicon memakai logo KA dari kop surat KELANA (`static/icons`), background login
= gambar home COT (`static/images/login-bg.jpg`).

Deploy ke IIS: lihat `DEPLOY.md` (masih memakai nama site/path PNU — sesuaikan dulu).
