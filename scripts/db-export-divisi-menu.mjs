/**
 * Saves the Divisi menu templates (dbo.App_DivisiMenu, edited under Divisi → Akses Menu) to
 * scripts/divisi-menu-template.json, so they survive a restore of the database from live —
 * which wipes every App_* table. `npm run db:seed-divisi-menu` puts them back.
 *
 *   npm run db:export-divisi-menu
 *
 * Read-only on the database. Keyed by Divisi name and Sub Modul path rather than ids, which
 * differ after a restore. Run it after changing a template in the app, then commit the file.
 */
import fs from 'node:fs';
import sql from 'mssql';

const FILE = new URL('./divisi-menu-template.json', import.meta.url);

const required = ['DB_SERVER', 'DB_DATABASE', 'DB_USER', 'DB_PASSWORD'];
const missing = required.filter((name) => !process.env[name]);
if (missing.length > 0) {
	console.error(`\n❌ Environment variable belum diisi: ${missing.join(', ')}\n`);
	process.exit(1);
}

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

try {
	if (!(await pool.request().query(`SELECT OBJECT_ID('dbo.App_DivisiMenu', 'U') AS t`)).recordset[0].t) {
		console.error('\n❌ dbo.App_DivisiMenu belum ada — tidak ada template untuk diekspor.\n');
		process.exitCode = 1;
	} else {
		const rows = (
			await pool.request().query(`
				SELECT t.Nama AS Divisi, sm.Path
				FROM dbo.App_DivisiMenu dm
				JOIN dbo.App_Divisi t   ON t.DivisiID = dm.DivisiID
				JOIN dbo.App_SubModul sm ON sm.SubModulID = dm.SubModulID`)
		).recordset;

		// Sorted, so a re-export of an unchanged template gives a byte-identical file and a
		// real change shows up as a small diff.
		const byDivisi = {};
		for (const r of rows) (byDivisi[r.Divisi] ??= []).push(r.Path);
		const sorted = Object.fromEntries(
			Object.keys(byDivisi)
				.sort((a, b) => a.localeCompare(b))
				.map((d) => [d, [...new Set(byDivisi[d])].sort()])
		);

		// Git on Windows checks the file out with CRLF; that alone is not a change.
		const before = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8').replaceAll('\r\n', '\n') : null;
		const after = JSON.stringify(sorted, null, '\t') + '\n';
		fs.writeFileSync(FILE, after);

		console.log(`\n✅ Template disimpan ke scripts/divisi-menu-template.json${before === after ? ' (tidak ada perubahan)' : ''}.\n`);
		for (const [d, paths] of Object.entries(sorted)) console.log(`   ${String(paths.length).padStart(4)}  ${d}`);
		console.log('\n   Jangan lupa commit file tersebut.\n');
	}
} finally {
	await pool.close();
}
