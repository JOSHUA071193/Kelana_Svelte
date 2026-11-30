/**
 * Puts the Divisi menu templates from scripts/divisi-menu-template.json back into
 * dbo.App_DivisiMenu — the step that makes a restore of the database from live repeatable
 * (see RESTORE-DEMO.md). `npm run db:export-divisi-menu` writes that file.
 *
 *   npm run db:seed-divisi-menu
 *
 * Idempotent and additive: a template row that is already there is left alone, one that is
 * missing is added, and nothing is ever deleted — so a template switched on in the app but not
 * yet exported survives a re-run. Such extra rows are listed, so you can export them.
 *
 * Divisi are matched by name (App_Divisi), Sub Modul by path; run
 * `npm run db:seed-menu` first so the paths exist. Names or paths that are not found are
 * reported and skipped, never guessed.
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
if (!fs.existsSync(FILE)) {
	console.error('\n❌ scripts/divisi-menu-template.json tidak ada — buat dulu dengan: npm run db:export-divisi-menu\n');
	process.exit(1);
}

/** @type {Record<string, string[]>} */
const template = JSON.parse(fs.readFileSync(FILE, 'utf8'));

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

if (!(await pool.request().query(`SELECT OBJECT_ID('dbo.App_DivisiMenu', 'U') AS t`)).recordset[0].t) {
	console.error('\n❌ dbo.App_DivisiMenu belum ada — jalankan dulu: npm run db:schema\n');
	await pool.close();
	process.exit(1);
}

const tx = new sql.Transaction(pool);
await tx.begin();
try {
	const divisiIds = new Map(
		(
			await new sql.Request(tx).query(
				`SELECT Nama AS Keterangan, DivisiID AS UrutID FROM dbo.App_Divisi`
			)
		).recordset.map((r) => [r.Keterangan.trim().toLowerCase(), String(r.UrutID)])
	);
	const subModulIds = new Map(
		(await new sql.Request(tx).query(`SELECT Path, SubModulID FROM dbo.App_SubModul`)).recordset.map((r) => [
			r.Path.toLowerCase(),
			r.SubModulID
		])
	);
	const existing = new Set(
		(await new sql.Request(tx).query(`SELECT DivisiID, SubModulID FROM dbo.App_DivisiMenu`)).recordset.map(
			(r) => `${r.DivisiID}:${r.SubModulID}`
		)
	);

	const unknownDivisi = [];
	const unknownPaths = new Set();
	const report = [];
	for (const [divisi, paths] of Object.entries(template)) {
		const divisiId = divisiIds.get(divisi.trim().toLowerCase());
		if (!divisiId) {
			unknownDivisi.push(divisi);
			continue;
		}
		let added = 0;
		for (const path of paths) {
			const subModulId = subModulIds.get(path.toLowerCase());
			if (!subModulId) {
				unknownPaths.add(path);
				continue;
			}
			if (existing.has(`${divisiId}:${subModulId}`)) continue;
			await new sql.Request(tx)
				.input('divisiId', sql.BigInt, divisiId)
				.input('subModulId', sql.Int, subModulId)
				.query(`INSERT INTO dbo.App_DivisiMenu (DivisiID, SubModulID, UserCreate, Created)
				        VALUES (@divisiId, @subModulId, 'seed', GETDATE())`);
			existing.add(`${divisiId}:${subModulId}`);
			added++;
		}
		report.push({ divisi, total: paths.length, added });
	}

	// Rows in the database that the file does not have — kept, but worth exporting.
	const wanted = new Set(
		Object.entries(template).flatMap(([d, paths]) => paths.map((p) => `${d.trim().toLowerCase()}|${p.toLowerCase()}`))
	);
	const extra = (
		await new sql.Request(tx).query(`
			SELECT t.Nama AS Divisi, sm.Path
			FROM dbo.App_DivisiMenu dm
			JOIN dbo.App_Divisi t   ON t.DivisiID = dm.DivisiID
			JOIN dbo.App_SubModul sm ON sm.SubModulID = dm.SubModulID
			ORDER BY t.Nama, sm.Path`)
	).recordset.filter((r) => !wanted.has(`${r.Divisi.trim().toLowerCase()}|${r.Path.toLowerCase()}`));

	await tx.commit();

	const totalAdded = report.reduce((n, r) => n + r.added, 0);
	console.log(`\n✅ Template menu divisi dipasang — ${totalAdded} baris ditambahkan${totalAdded === 0 ? ' (sudah lengkap)' : ''}.\n`);
	for (const r of report) {
		console.log(`   ${String(r.total).padStart(4)} menu  ${r.divisi}${r.added ? `  (+${r.added})` : ''}`);
	}
	if (unknownDivisi.length > 0) {
		console.log(`\n   ⚠️  Divisi tidak ditemukan di App_Divisi (dilewati): ${unknownDivisi.join(', ')}`);
	}
	if (unknownPaths.size > 0) {
		console.log(`   ⚠️  Sub Modul tidak ditemukan (dilewati — sudah jalankan db:seed-menu?): ${[...unknownPaths].join(', ')}`);
	}
	if (extra.length > 0) {
		console.log(`\n   ℹ️  ${extra.length} baris template ada di database tapi belum di file (dibiarkan).`);
		console.log('      Simpan ke file dengan: npm run db:export-divisi-menu');
	}
	console.log('');
} catch (err) {
	await tx.rollback().catch(() => {});
	console.error(`\n❌ Dibatalkan, tidak ada perubahan: ${err.message}\n`);
	process.exitCode = 1;
} finally {
	await pool.close();
}
