/**
 * Applies scripts/schema-app-tables.sql — the `App_*` tables this application owns.
 *
 *   npm run db:schema
 *
 * Every statement in that file is guarded by an existence check, so this is safe to re-run
 * and never drops or alters anything. Batches are split on `GO`, which is a client
 * directive rather than T-SQL, so the same file also opens cleanly in SSMS.
 */
import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';

const required = ['DB_SERVER', 'DB_DATABASE', 'DB_USER', 'DB_PASSWORD'];
const missing = required.filter((name) => !process.env[name]);
if (missing.length > 0) {
	console.error(`\n❌ Environment variable belum diisi: ${missing.join(', ')}\n`);
	process.exit(1);
}

const file = path.join(import.meta.dirname, 'schema-app-tables.sql');
const batches = fs
	.readFileSync(file, 'utf8')
	.split(/^GO$/m)
	.map((b) => b.trim())
	.filter(Boolean);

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
	connectionTimeout: 15_000,
	requestTimeout: 60_000
});

console.log(`\n🔧 ${process.env.DB_DATABASE} — menjalankan ${batches.length} batch\n`);

const TABLES = [
	'App_Modul',
	'App_SubModul',
	'App_User',
	'App_UserMenu',
	'App_UserSession',
	'App_LoginHistory',
	'App_ChatMessage',
	'App_ChatDirectMessage',
	'App_ChatRead',
	'App_ChatFile'
];

async function present() {
	const rows = (
		await pool.request().query(
			`SELECT name FROM sys.tables WHERE name IN (${TABLES.map((t) => `'${t}'`).join(', ')})`
		)
	).recordset.map((r) => r.name);
	return new Set(rows);
}

const before = await present();

for (const [i, batch] of batches.entries()) {
	try {
		await pool.request().batch(batch);
		process.stdout.write(`   batch ${i + 1}/${batches.length} ok\n`);
	} catch (err) {
		console.error(`\n❌ batch ${i + 1} gagal: ${err.message}\n`);
		console.error(batch.split('\n').slice(0, 6).join('\n'));
		await pool.close();
		process.exit(1);
	}
}

const after = await present();

console.log('\n📋 Hasil:');
for (const t of TABLES) {
	const had = before.has(t);
	const has = after.has(t);
	console.log(`   ${t.padEnd(18)} ${has ? (had ? 'sudah ada (dilewati)' : 'DIBUAT') : '❌ gagal'}`);
}

await pool.close();
console.log('\nBerikutnya:  npm run db:seed-menu');
console.log("             ADMIN_USER=admin ADMIN_PASSWORD='...' npm run db:seed-admin\n");
