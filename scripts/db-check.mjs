/**
 * Standalone SQL Server connectivity check — run before wiring the app to the DB.
 *
 *   npm run db:check
 *
 * Reads credentials from `.env` (via Node's built-in --env-file) so it can be run
 * without starting SvelteKit. Every statement here is READ-ONLY: it only asks the
 * server who we are and what tables exist. Safe to point at a production database.
 */
import sql from 'mssql';

const required = ['DB_SERVER', 'DB_DATABASE', 'DB_USER', 'DB_PASSWORD'];
const missing = required.filter((name) => !process.env[name]);

if (missing.length > 0) {
	console.error(`\n❌ Environment variable belum diisi: ${missing.join(', ')}`);
	console.error('   Salin .env.example jadi .env, lalu isi nilainya.\n');
	process.exit(1);
}

const config = {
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
};

console.log(`\n🔌 Menyambung ke ${config.server}:${config.port} / ${config.database} ...`);

let pool;
try {
	pool = await sql.connect(config);
} catch (err) {
	console.error(`\n❌ Gagal konek: ${err.message}\n`);
	if (err.code) console.error(`   Kode error: ${err.code}`);
	console.error('\n   Hal yang biasa jadi penyebab:');
	console.error('   • SQL Server belum mengizinkan koneksi TCP/IP (cek SQL Server Configuration Manager)');
	console.error('   • Port 1433 diblokir firewall');
	console.error('   • SQL Server Authentication belum diaktifkan (harus Mixed Mode, bukan Windows-only)');
	console.error('   • Username/password salah, atau login belum diberi akses ke database tsb\n');
	process.exit(1);
}

const [info] = (
	await pool.request().query('SELECT @@VERSION AS version, DB_NAME() AS db, SUSER_SNAME() AS login')
).recordset;

console.log('\n✅ Koneksi berhasil!\n');
console.log(`   Database : ${info.db}`);
console.log(`   Login    : ${info.login}`);
console.log(`   Versi    : ${info.version.split('\n')[0].trim()}`);

const tables = (
	await pool.request().query(`
		SELECT TABLE_SCHEMA AS sch, TABLE_NAME AS name
		FROM INFORMATION_SCHEMA.TABLES
		WHERE TABLE_TYPE = 'BASE TABLE'
		ORDER BY TABLE_SCHEMA, TABLE_NAME
	`)
).recordset;

console.log(`\n   Jumlah tabel terbaca: ${tables.length}`);
if (tables.length > 0) {
	const preview = tables.slice(0, 40);
	console.log(`   ${tables.length > 40 ? `40 pertama` : 'Daftar tabel'}:`);
	for (const t of preview) console.log(`     • ${t.sch}.${t.name}`);
	if (tables.length > 40) console.log(`     ... dan ${tables.length - 40} lainnya`);
}

console.log('');
await pool.close();
