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

## Modul (dari Web.Sitemap COT)

| Modul | Menu | Sudah dibangun |
|---|---|---|
| Sales | 24 | Master: Group Barang & Divisi, Supervisor, Area, Tipe Harga, Segment/Tipe/Group |
| Purchase | 10 | – |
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

Belum: Barang, Customer, Supplier, Salesman, Link Salesman, Kredit Limit, MasterList
Customer-Salesman, Rencana Kunjungan, Daftar Perkiraan, dan grid "harga per prinsipal" di Tipe Harga.

Inti yang sudah jalan: login, sidebar menu dari DB + hak akses per user, Manajemen User,
Divisi (+ template menu), Modul & Sub Modul, profil, tema, chat, PWA.

Deploy ke IIS: lihat `DEPLOY.md` (masih memakai nama site/path PNU — sesuaikan dulu).
