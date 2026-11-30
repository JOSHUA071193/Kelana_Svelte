/**
 * Creates the first administrator account, solving the chicken-and-egg problem: users are
 * normally created from inside the app, but nobody can log in to do that yet.
 *
 *   ADMIN_USER=admin ADMIN_PASSWORD='...' npm run db:seed-admin
 *
 * The password is read from an environment variable so it never appears in this file, in
 * chat, or in shell history when set via a .env file. It is stored as a scrypt hash using
 * the exact same routine the app uses at login (src/lib/server/password.ts).
 *
 * Re-running for an existing username resets that account's password and re-grants admin
 * plus every menu, rather than creating a duplicate.
 */
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import sql from 'mssql';

const scrypt = promisify(crypto.scrypt);

// Kept in sync with src/lib/server/password.ts — same format string, same parameters.
const PARAMS = { N: 16_384, r: 8, p: 1 };
const MAX_MEM = 128 * PARAMS.N * PARAMS.r * 2;

async function hashPassword(password) {
	const salt = crypto.randomBytes(16);
	const derived = await scrypt(password.normalize('NFKC'), salt, 32, { ...PARAMS, maxmem: MAX_MEM });
	return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('base64'), derived.toString('base64')].join('$');
}

const required = ['DB_SERVER', 'DB_DATABASE', 'DB_USER', 'DB_PASSWORD'];
const missing = required.filter((name) => !process.env[name]);
if (missing.length > 0) {
	console.error(`\n❌ Environment variable belum diisi: ${missing.join(', ')}\n`);
	process.exit(1);
}

const username = (process.env.ADMIN_USER ?? '').trim();
const password = process.env.ADMIN_PASSWORD ?? '';
const nama = (process.env.ADMIN_NAMA ?? '').trim() || username;

if (!username || !password) {
	console.error('\n❌ ADMIN_USER dan ADMIN_PASSWORD wajib diisi.\n');
	console.error('   Contoh (PowerShell):');
	console.error('     $env:ADMIN_USER="admin"; $env:ADMIN_PASSWORD="RahasiaKuat123"; npm run db:seed-admin\n');
	console.error('   Atau tambahkan ADMIN_USER / ADMIN_PASSWORD ke file .env, lalu hapus lagi setelah selesai.\n');
	process.exit(1);
}
if (password.length < 8) {
	console.error('\n❌ Password minimal 8 karakter.\n');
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

const passwordHash = await hashPassword(password);

const existing = (
	await pool.request().input('u', username).query('SELECT UserID FROM dbo.App_User WHERE UserName = @u')
).recordset;

let userId;
if (existing.length > 0) {
	userId = existing[0].UserID;
	await pool.request()
		.input('id', userId).input('hash', passwordHash).input('nama', nama)
		.query(`UPDATE dbo.App_User
		        SET PasswordHash = @hash, Nama = @nama, IsAdmin = 1, IsAktif = 1, Updated = GETDATE()
		        WHERE UserID = @id`);
	console.log(`\n✅ User "${username}" sudah ada — password direset, status admin & aktif dipastikan.`);
} else {
	userId = (
		await pool.request()
			.input('u', username).input('hash', passwordHash).input('nama', nama)
			.query(`INSERT INTO dbo.App_User (UserName, Nama, PasswordHash, AvatarColor, IsAdmin, IsAktif, UserCreate, Created)
			        OUTPUT INSERTED.UserID
			        VALUES (@u, @nama, @hash, '#6366f1', 1, 1, 'seed', GETDATE())`)
	).recordset[0].UserID;
	console.log(`\n✅ User admin "${username}" dibuat.`);
}

// Grant every active Sub Modul. An admin can reach /admin/* via IsAdmin regardless, but
// without these rows the rest of the sidebar would be empty on first login.
const granted = await pool.request().input('id', userId).query(`
	MERGE dbo.App_UserMenu AS target
	USING (SELECT @id AS UserID, SubModulID FROM dbo.App_SubModul WHERE IsAktif = 1) AS src
	   ON target.UserID = src.UserID AND target.SubModulID = src.SubModulID
	WHEN MATCHED THEN UPDATE SET IsAktif = 1, UserUpdate = 'seed', Updated = GETDATE()
	WHEN NOT MATCHED THEN
	   INSERT (UserID, SubModulID, IsAktif, UserCreate, Created)
	   VALUES (src.UserID, src.SubModulID, 1, 'seed', GETDATE());`);

console.log(`   Semua Sub Modul aktif diberikan (${granted.rowsAffected[0]} baris izin).`);
console.log(`   Silakan login dengan username tersebut.\n`);

await pool.close();
