/**
 * Fills dbo.App_Modul and dbo.App_SubModul with the catalog the app already ships with
 * (lihat menu-catalog.json) so nobody has to type 40 rows by hand. Re-run it after restoring
 * the database from live, which drops any menu added since.
 *
 * The catalog below is the menu as it stands in the database (names, groups, order): when a
 * menu is added or moved in Admin › Modul & Sub Modul, bring it over here too. When a menu is
 * removed or merged into another page, move its path to RETIRED below instead of just
 * deleting the line — otherwise a database that still has the old row keeps showing it.
 *
 *   npm run db:seed-menu
 *
 * Safe to re-run: rows are matched by Modul name / Sub Modul path, so an existing catalog
 * is updated in place rather than duplicated. Nothing is ever deleted — retired menus are
 * only switched off.
 */
import sql from 'mssql';
import { readFileSync } from 'node:fs';

const required = ['DB_SERVER', 'DB_DATABASE', 'DB_USER', 'DB_PASSWORD'];
const missing = required.filter((name) => !process.env[name]);
if (missing.length > 0) {
	console.error(`\n❌ Environment variable belum diisi: ${missing.join(', ')}\n`);
	process.exit(1);
}

// Katalog ada di src/lib/config/menu-catalog.json (juga dipakai halaman placeholder menu yang
// belum dimigrasi). `level`: 0 = tanpa grup, 1 = Master, 2 = Transaksi, 3 = Report.
const CATALOG = JSON.parse(
	readFileSync(new URL('../src/lib/config/menu-catalog.json', import.meta.url), 'utf8')
).modules;

const pool = await sql.connect({
	server: process.env.DB_SERVER,
	database: process.env.DB_DATABASE,
	user: process.env.DB_USER,
	password: process.env.DB_PASSWORD,
	port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 1433,
	options: {
		encrypt: process.env.DB_ENCRYPT ? process.env.DB_ENCRYPT === 'true' : false,
		trustServerCertificate: process.env.DB_TRUST_CERT ? process.env.DB_TRUST_CERT === 'true' : true,
		enableArithAbort: true
	},
	connectionTimeout: 15_000
});

let modulBaru = 0, modulUpdate = 0, subBaru = 0, subUpdate = 0;

for (const modul of CATALOG) {
	const existing = (
		await pool.request().input('nama', modul.nama)
			.query('SELECT ModulID FROM dbo.App_Modul WHERE Nama = @nama')
	).recordset;

	let modulId;
	if (existing.length > 0) {
		modulId = existing[0].ModulID;
		await pool.request()
			.input('id', modulId).input('icon', modul.icon).input('urutan', modul.urutan)
			.query('UPDATE dbo.App_Modul SET Icon = @icon, Urutan = @urutan, IsAktif = 1 WHERE ModulID = @id');
		modulUpdate++;
	} else {
		modulId = (
			await pool.request()
				.input('nama', modul.nama).input('icon', modul.icon).input('urutan', modul.urutan)
				.query(`INSERT INTO dbo.App_Modul (Nama, Icon, Urutan, IsAktif)
				        OUTPUT INSERTED.ModulID VALUES (@nama, @icon, @urutan, 1)`)
		).recordset[0].ModulID;
		modulBaru++;
	}

	for (const sub of modul.sub) {
		// Path is the natural identity of a menu — it's what routing matches on.
		const found = (
			await pool.request().input('path', sub.path)
				.query('SELECT SubModulID FROM dbo.App_SubModul WHERE Path = @path')
		).recordset;

		if (found.length > 0) {
			await pool.request()
				.input('id', found[0].SubModulID).input('modulId', modulId).input('nama', sub.nama)
				.input('level', sub.level).input('urutan', sub.urutan)
				.query(`UPDATE dbo.App_SubModul
				        SET ModulID = @modulId, Nama = @nama, GroupLevel = @level, Urutan = @urutan, IsAktif = 1
				        WHERE SubModulID = @id`);
			subUpdate++;
		} else {
			await pool.request()
				.input('modulId', modulId).input('nama', sub.nama).input('path', sub.path)
				.input('level', sub.level).input('urutan', sub.urutan)
				.query(`INSERT INTO dbo.App_SubModul (ModulID, Nama, Path, GroupLevel, Urutan, IsAktif)
				        VALUES (@modulId, @nama, @path, @level, @urutan, 1)`);
			subBaru++;
		}
	}
}

// Menus whose page was removed or merged into another one. Switched off (IsAktif = 0), never
// deleted, so their permission rows and history stay intact.
// /gl/report/rugi-laba-cost-center and /gl/report/arus-kas (ReportGL6 / ReportGL7): empty pages in
// COT, hidden from every role there (roles="xxxx"), so hidden here too.
const RETIRED = ['/gl/report/rugi-laba-cost-center', '/gl/report/arus-kas'];

let subPensiun = 0;
for (const path of RETIRED) {
	subPensiun += (
		await pool.request().input('path', path)
			.query('UPDATE dbo.App_SubModul SET IsAktif = 0 WHERE Path = @path AND IsAktif = 1')
	).rowsAffected[0];
}

console.log(`\n✅ Katalog menu tersimpan.`);
console.log(`   Modul     : ${modulBaru} baru, ${modulUpdate} diperbarui`);
console.log(`   Sub Modul : ${subBaru} baru, ${subUpdate} diperbarui, ${subPensiun} dinonaktifkan (menu pensiun)\n`);

await pool.close();
