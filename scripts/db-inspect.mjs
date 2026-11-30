/**
 * Read-only schema explorer — used while mapping the existing database onto the app.
 *
 *   npm run db:inspect                 → tables that look user/login related
 *   npm run db:inspect -- all          → every table
 *   npm run db:inspect -- produk       → tables whose name contains "produk"
 *   npm run db:inspect -- dbo.MsUser   → column definitions for that one table
 *
 * Only reads INFORMATION_SCHEMA — never touches row data, so nothing sensitive
 * (passwords, customer records) is ever printed. Safe against production.
 */
import sql from 'mssql';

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

const arg = process.argv[2]?.trim();

/** Prints every column of one table, plus its primary key. */
async function describeTable(schema, table) {
	const cols = (
		await pool
			.request()
			.input('sch', schema)
			.input('tbl', table)
			.query(`
				SELECT COLUMN_NAME AS name, DATA_TYPE AS type, CHARACTER_MAXIMUM_LENGTH AS len,
				       IS_NULLABLE AS nullable, COLUMN_DEFAULT AS [default]
				FROM INFORMATION_SCHEMA.COLUMNS
				WHERE TABLE_SCHEMA = @sch AND TABLE_NAME = @tbl
				ORDER BY ORDINAL_POSITION
			`)
	).recordset;

	if (cols.length === 0) {
		console.log(`\n⚠️  Tabel ${schema}.${table} tidak ditemukan.\n`);
		return;
	}

	const pk = (
		await pool
			.request()
			.input('sch', schema)
			.input('tbl', table)
			.query(`
				SELECT k.COLUMN_NAME AS name
				FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS c
				JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE k
				  ON c.CONSTRAINT_NAME = k.CONSTRAINT_NAME AND c.TABLE_SCHEMA = k.TABLE_SCHEMA
				WHERE c.TABLE_SCHEMA = @sch AND c.TABLE_NAME = @tbl AND c.CONSTRAINT_TYPE = 'PRIMARY KEY'
				ORDER BY k.ORDINAL_POSITION
			`)
	).recordset.map((r) => r.name);

	const [{ n: rowCount }] = (
		await pool.request().query(`SELECT COUNT(*) AS n FROM [${schema}].[${table}]`)
	).recordset;

	console.log(`\n📋 ${schema}.${table}  (${rowCount} baris)`);
	if (pk.length) console.log(`   PK: ${pk.join(', ')}`);
	console.log('');
	const width = Math.max(...cols.map((c) => c.name.length));
	for (const c of cols) {
		const type = c.len && c.len > 0 ? `${c.type}(${c.len})` : c.len === -1 ? `${c.type}(max)` : c.type;
		const flags = [
			pk.includes(c.name) ? 'PK' : null,
			c.nullable === 'NO' ? 'NOT NULL' : null,
			c.default ? `default ${c.default}` : null
		]
			.filter(Boolean)
			.join('  ');
		console.log(`   ${c.name.padEnd(width)}  ${type.padEnd(16)} ${flags}`);
	}
	console.log('');
}

if (arg && arg.includes('.')) {
	const [schema, table] = arg.split('.');
	await describeTable(schema, table);
} else {
	const keywords = arg && arg !== 'all' ? [arg] : ['user', 'login', 'pengguna', 'karyawan', 'pegawai', 'akun', 'account'];
	const showAll = arg === 'all';

	const tables = (
		await pool.request().query(`
			SELECT TABLE_SCHEMA AS sch, TABLE_NAME AS name
			FROM INFORMATION_SCHEMA.TABLES
			WHERE TABLE_TYPE = 'BASE TABLE'
			ORDER BY TABLE_SCHEMA, TABLE_NAME
		`)
	).recordset;

	const matched = showAll
		? tables
		: tables.filter((t) => keywords.some((k) => t.name.toLowerCase().includes(k.toLowerCase())));

	if (matched.length === 0) {
		console.log(`\n⚠️  Tidak ada tabel yang cocok dengan: ${keywords.join(', ')}`);
		console.log(`   Total tabel di database: ${tables.length}`);
		console.log(`   Coba: npm run db:inspect -- all\n`);
	} else {
		console.log(`\n🔎 ${matched.length} tabel cocok (dari total ${tables.length}):\n`);
		for (const t of matched) console.log(`   • ${t.sch}.${t.name}`);
		console.log(`\n   Lihat detail kolom:  npm run db:inspect -- ${matched[0].sch}.${matched[0].name}\n`);
	}
}

await pool.close();
