/**
 * Migrates user accounts from the old ASP.NET app (dbo.aspnet_Users + dbo.aspnet_Membership)
 * into dbo.App_User. Idempotent — safe to run again and again while both apps are in use:
 *
 *   npm run db:migrate-users              → dry run: shows what would change, writes nothing
 *   npm run db:migrate-users -- --apply   → does it, in one transaction
 *
 * Users are matched by UserName (trimmed; case-insensitive, like the column's collation).
 * Every account this script creates is marked UserCreate = 'migrasi-aspnet', which is how a
 * later run tells "migrated by me" apart from accounts made in the new app:
 *
 *   • not in App_User yet                    → inserted
 *   • migrated, never logged in here yet     → password re-synced from the old app
 *   • migrated, already logged in here       → password left alone (the new app owns it now)
 *   • migrated, disabled in the old app      → disabled here too (never re-enabled — that
 *                                              stays an admin decision in the new app)
 *   • in the old "Administrators" role       → IsAdmin = 1 plus every active Sub Modul when
 *                                              inserted; a later run only ever revokes
 *                                              IsAdmin (user left the role), never re-grants,
 *                                              so a revoke made here sticks
 *   • created in the new app (dex, demo, …)  → never touched, listed as a conflict
 *
 * Divisi comes from the old roles via ROLE_DIVISI below, set once at insert (after that it
 * is edited in Manajemen User). A user holding roles of several Divisi gets the one with the
 * most of their roles; a tie goes to whichever comes first in ROLE_DIVISI. Administrators
 * always means IT & Sistem. Roles not listed (IU, Kasir, DRBM, DRBU, PA, Test, Users) do not
 * count; a user with none of the listed roles gets no Divisi.
 *
 * Passwords are not reset: the old SHA1 hash is copied as `aspnet-sha1$<salt>$<hash>`, which
 * src/lib/server/password.ts verifies and upgrades to scrypt on the first successful login.
 * The app must therefore be deployed with that password.ts before migrated users log in.
 *
 * Everyone else starts with their Divisi's menu template (Master Divisi → Akses Menu,
 * dbo.App_DivisiMenu), exactly like a user created by hand — so fill those templates in
 * before running --apply. That too happens only at insert.
 *
 * Deliberately NOT migrated: deletions (a user removed from the old app is only reported).
 */
import sql from 'mssql';

const MARKER = 'migrasi-aspnet';
const LEGACY_PREFIX = 'aspnet-sha1$';
const apply = process.argv.includes('--apply');

// Divisi (by its name in App_Divisi, so the mapping survives a DB whose UrutIDs
// differ) → old roles. Order is the tie-break priority. `always` wins outright.
const ROLE_DIVISI = [
	// Role di Web.Sitemap aplikasi COT KELANA.
	{ divisi: 'IT & Sistem', roles: ['Administrators', 'Super'], always: true },
	{ divisi: 'Sales', roles: ['SALES'] },
	{ divisi: 'Purchasing', roles: ['PUR'] },
	{ divisi: 'Gudang', roles: ['INV'] },
	{ divisi: 'Finance & Accounting', roles: ['ACC'] }
];
const lit = (s) => `N'${s.replaceAll("'", "''")}'`;
const roleDivisiValues = ROLE_DIVISI.flatMap((d, i) =>
	d.roles.map((r) => `(${lit(r)}, ${lit(d.divisi)}, ${i}, ${d.always ? 1 : 0})`)
).join(',\n\t\t       ');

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

const tables = (
	await pool.request().query(`SELECT OBJECT_ID('dbo.App_User', 'U') AS app,
	                                   OBJECT_ID('dbo.App_DivisiMenu', 'U') AS template,
	                                   OBJECT_ID('dbo.aspnet_Membership', 'U') AS legacy`)
).recordset[0];
if (!tables.app || !tables.template) {
	console.error('\n❌ Tabel App_User / App_DivisiMenu belum ada — jalankan dulu: npm run db:schema\n');
	process.exit(1);
}
if (!tables.legacy) {
	console.error('\n❌ dbo.aspnet_Membership tidak ditemukan di database ini.\n');
	process.exit(1);
}

// Dry run and --apply run the very same statements; a dry run just rolls back at the end,
// so the numbers it prints are exactly what --apply would do.
const tx = new sql.Transaction(pool);
await tx.begin();
const run = (text) => new sql.Request(tx).input('marker', MARKER).input('prefix', LEGACY_PREFIX).query(text);

try {
	// One row per legacy account, already shaped like App_User. COLLATE so comparisons with
	// App_User never trip over tempdb having a different default collation.
	// Sent as a plain batch on purpose: `query()` always goes through sp_executesql, and a
	// #temp table created inside that is gone again before the next statement.
	await new sql.Request(tx).batch(`
		CREATE TABLE #roleDivisi (RoleName nvarchar(256) COLLATE DATABASE_DEFAULT NOT NULL,
		                          Divisi varchar(70) COLLATE DATABASE_DEFAULT NOT NULL,
		                          Prioritas int NOT NULL, Wajib bit NOT NULL);
		INSERT INTO #roleDivisi (RoleName, Divisi, Prioritas, Wajib)
		VALUES ${roleDivisiValues};

		-- Users this run inserts, so admin menus are granted to them only — never re-granted.
		CREATE TABLE #inserted (UserID int NOT NULL, IsAdmin bit NOT NULL);

		SELECT LTRIM(RTRIM(u.UserName)) COLLATE DATABASE_DEFAULT AS UserName,
		       LEFT(LTRIM(RTRIM(u.UserName)), 50)
		           COLLATE DATABASE_DEFAULT AS Nama,
		       (N'${LEGACY_PREFIX}' + m.PasswordSalt + N'$' + m.Password) COLLATE DATABASE_DEFAULT AS PasswordHash,
		       CAST(CASE WHEN m.IsApproved = 1 AND m.IsLockedOut = 0 THEN 1 ELSE 0 END AS bit) AS IsAktif,
		       CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.aspnet_UsersInRoles ur
		                              JOIN dbo.aspnet_Roles r ON r.RoleId = ur.RoleId
		                              WHERE ur.UserId = u.UserId AND r.LoweredRoleName = 'administrators')
		                 THEN 1 ELSE 0 END AS bit) AS IsAdmin,
		       d.DivisiID,
		       m.CreateDate
		INTO #src
		FROM dbo.aspnet_Users u
		JOIN dbo.aspnet_Membership m ON m.UserId = u.UserId
		-- Divisi: an 'always' role first, then the Divisi with most of the user's roles.
		OUTER APPLY (SELECT TOP 1 t.DivisiID AS DivisiID
		             FROM dbo.aspnet_UsersInRoles ur
		             JOIN dbo.aspnet_Roles r ON r.RoleId = ur.RoleId
		             JOIN #roleDivisi rd ON rd.RoleName = r.RoleName
		             JOIN dbo.App_Divisi t ON t.Nama = rd.Divisi
		             WHERE ur.UserId = u.UserId
		             GROUP BY t.DivisiID, rd.Prioritas
		             ORDER BY MAX(CAST(rd.Wajib AS int)) DESC, COUNT(*) DESC, rd.Prioritas) d
		WHERE u.IsAnonymous = 0 AND m.PasswordFormat = 1;`);

	const skippedFormat = (
		await run(`SELECT u.UserName, m.PasswordFormat FROM dbo.aspnet_Users u
		           JOIN dbo.aspnet_Membership m ON m.UserId = u.UserId
		           WHERE u.IsAnonymous = 0 AND m.PasswordFormat <> 1`)
	).recordset;

	const duplicates = (
		await run(`SELECT UserName FROM #src GROUP BY UserName HAVING COUNT(*) > 1`)
	).recordset;
	if (duplicates.length > 0) {
		throw new Error(`Username ganda di aplikasi lama (setelah trim): ${duplicates.map((d) => d.UserName).join(', ')}`);
	}
	const tooLong = (await run(`SELECT UserName FROM #src WHERE LEN(UserName) > 50 OR UserName = ''`)).recordset;
	if (tooLong.length > 0) {
		throw new Error(`Username kosong / lebih dari 50 karakter: ${tooLong.map((d) => d.UserName).join(', ')}`);
	}

	// A Divisi named in ROLE_DIVISI but missing here would silently leave people without one.
	const missingDivisi = (
		await run(`SELECT DISTINCT rd.Divisi FROM #roleDivisi rd
		           WHERE NOT EXISTS (SELECT 1 FROM dbo.App_Divisi t
		                             WHERE t.Nama = rd.Divisi)`)
	).recordset;
	if (missingDivisi.length > 0) {
		throw new Error(`Divisi tidak ditemukan di App_Divisi: ${missingDivisi.map((d) => d.Divisi).join(', ')} — sesuaikan ROLE_DIVISI`);
	}

	const conflicts = (
		await run(`SELECT s.UserName FROM #src s JOIN dbo.App_User a ON a.UserName = s.UserName
		           WHERE ISNULL(a.UserCreate, '') <> @marker ORDER BY s.UserName`)
	).recordset;

	const inserted = await run(`
		INSERT INTO dbo.App_User (UserName, Nama, PasswordHash, AvatarColor, DivisiID, IsAdmin, IsAktif, UserCreate, Created)
		OUTPUT INSERTED.UserID, INSERTED.IsAdmin INTO #inserted (UserID, IsAdmin)
		SELECT s.UserName, s.Nama, s.PasswordHash,
		       -- Same palette as Manajemen User; derived from the name so it is stable.
		       CHOOSE(ABS(CHECKSUM(s.UserName) % 7) + 1,
		              '#6366f1', '#0ea5e9', '#16a34a', '#ea580c', '#dc2626', '#9333ea', '#0d9488'),
		       s.DivisiID, s.IsAdmin, s.IsAktif, @marker, s.CreateDate
		FROM #src s
		WHERE NOT EXISTS (SELECT 1 FROM dbo.App_User a WHERE a.UserName = s.UserName);`);

	// Like db:seed-admin: IsAdmin alone only opens /admin/*, the rest of the sidebar would be
	// empty. Brand-new users have no App_UserMenu rows yet, so a plain INSERT cannot collide.
	const adminMenus = await run(`
		INSERT INTO dbo.App_UserMenu (UserID, SubModulID, IsAktif, UserCreate, Created)
		SELECT i.UserID, sm.SubModulID, 1, @marker, GETDATE()
		FROM #inserted i CROSS JOIN dbo.App_SubModul sm
		WHERE i.IsAdmin = 1 AND sm.IsAktif = 1;`);

	// Everyone else: their Divisi's template, the same thing createUser does in the app.
	const templateMenus = await run(`
		INSERT INTO dbo.App_UserMenu (UserID, SubModulID, IsAktif, UserCreate, Created)
		SELECT i.UserID, dm.SubModulID, 1, @marker, GETDATE()
		FROM #inserted i
		JOIN dbo.App_User a        ON a.UserID = i.UserID
		JOIN dbo.App_DivisiMenu dm ON dm.DivisiID = a.DivisiID
		JOIN dbo.App_SubModul sm   ON sm.SubModulID = dm.SubModulID AND sm.IsAktif = 1
		WHERE i.IsAdmin = 0;`);

	// Divisi whose template is still empty: their new users would start with no menus at all.
	const emptyTemplates = (
		await run(`SELECT t.Nama AS Divisi, COUNT(*) AS n
		           FROM #inserted i
		           JOIN dbo.App_User a     ON a.UserID = i.UserID
		           JOIN dbo.App_Divisi t  ON t.DivisiID = a.DivisiID
		           WHERE i.IsAdmin = 0
		             AND NOT EXISTS (SELECT 1 FROM dbo.App_DivisiMenu dm WHERE dm.DivisiID = a.DivisiID)
		           GROUP BY t.Nama ORDER BY t.Nama`)
	).recordset;

	// Only while the stored hash is still the legacy one: once someone has logged in here it
	// became scrypt, and from then on the new app is where that password is changed.
	const resynced = await run(`
		UPDATE a SET PasswordHash = s.PasswordHash, UserUpdate = @marker, Updated = GETDATE()
		FROM dbo.App_User a JOIN #src s ON a.UserName = s.UserName
		WHERE a.UserCreate = @marker
		  AND LEFT(a.PasswordHash, LEN(@prefix)) = @prefix
		  AND a.PasswordHash <> s.PasswordHash;`);

	// One-way: switched off in the old app → switched off here. getSessionUser rejects an
	// inactive user on the next request, so open sessions end too.
	const disabled = await run(`
		UPDATE a SET IsAktif = 0, UserUpdate = @marker, Updated = GETDATE()
		OUTPUT INSERTED.UserName
		FROM dbo.App_User a JOIN #src s ON a.UserName = s.UserName
		WHERE a.UserCreate = @marker AND a.IsAktif = 1 AND s.IsAktif = 0;`);

	// Same one-way rule for admin rights: dropped from Administrators in the old app → no
	// longer admin here. Granting stays at insert time only (see the header).
	const demoted = await run(`
		UPDATE a SET IsAdmin = 0, UserUpdate = @marker, Updated = GETDATE()
		OUTPUT INSERTED.UserName
		FROM dbo.App_User a JOIN #src s ON a.UserName = s.UserName
		WHERE a.UserCreate = @marker AND a.IsAdmin = 1 AND s.IsAdmin = 0;`);

	const gone = (
		await run(`SELECT a.UserName FROM dbo.App_User a
		           WHERE a.UserCreate = @marker
		             AND NOT EXISTS (SELECT 1 FROM #src s WHERE s.UserName = a.UserName)
		           ORDER BY a.UserName`)
	).recordset;

	const totals = (
		await run(`SELECT COUNT(*) AS total,
		                  SUM(CASE WHEN a.UserCreate = @marker THEN 1 ELSE 0 END) AS migrated,
		                  SUM(CASE WHEN a.UserCreate = @marker AND LEFT(a.PasswordHash, LEN(@prefix)) = @prefix
		                           THEN 1 ELSE 0 END) AS notYetLoggedIn,
		                  SUM(CASE WHEN a.UserCreate = @marker AND a.IsAktif = 1 THEN 1 ELSE 0 END) AS active
		           FROM dbo.App_User a`)
	).recordset[0];

	const admins = (
		await run(`SELECT a.UserName FROM dbo.App_User a
		           WHERE a.UserCreate = @marker AND a.IsAdmin = 1 ORDER BY a.UserName`)
	).recordset;

	const perDivisi = (
		await run(`SELECT ISNULL(t.Nama, '(tanpa divisi)') AS Divisi, COUNT(*) AS n
		           FROM #inserted i JOIN dbo.App_User a ON a.UserID = i.UserID
		           LEFT JOIN dbo.App_Divisi t ON t.DivisiID = a.DivisiID
		           GROUP BY t.Nama ORDER BY COUNT(*) DESC`)
	).recordset;

	const source = (await run(`SELECT COUNT(*) AS n FROM #src`)).recordset[0].n;

	if (apply) await tx.commit();
	else await tx.rollback();

	const names = (rows) => (rows.length ? `  (${rows.map((r) => r.UserName).join(', ')})` : '');
	const line = (label, value) => console.log(`   ${label.padEnd(40)}: ${value}`);
	console.log(apply ? '\n✅ Migrasi user selesai.\n' : '\n🔎 DRY RUN — tidak ada yang ditulis. Tambahkan --apply untuk menjalankan.\n');
	line('User di aplikasi lama', source);
	line(apply ? 'Ditambahkan' : 'Akan ditambahkan', inserted.rowsAffected[0]);
	line('  izin menu untuk admin baru', adminMenus.rowsAffected[0]);
	line('  izin menu dari template divisi', templateMenus.rowsAffected[0]);
	line(apply ? 'Password disinkron ulang' : 'Password akan disinkron ulang', resynced.rowsAffected[0]);
	line(apply ? 'Dinonaktifkan' : 'Akan dinonaktifkan', disabled.recordset.length + names(disabled.recordset));
	line(apply ? 'Hak admin dicabut' : 'Hak admin akan dicabut', demoted.recordset.length + names(demoted.recordset));
	line('Dilewati — dibuat di aplikasi baru', conflicts.length + names(conflicts));
	if (skippedFormat.length > 0) {
		line('Dilewati — password tidak di-hash', skippedFormat.length + names(skippedFormat));
	}
	if (gone.length > 0) {
		line('Sudah tidak ada di aplikasi lama', `${gone.length}${names(gone)} — tidak dihapus`);
	}
	console.log(`\n   App_User ${apply ? 'sekarang' : 'setelah --apply'}: ${totals.total} user, ${totals.migrated ?? 0} hasil migrasi `
		+ `(${totals.active ?? 0} aktif, ${totals.notYetLoggedIn ?? 0} belum pernah login di aplikasi baru).`);
	if (admins.length > 0) {
		console.log(`\n   🔑 Admin hasil migrasi (${admins.length}, dari role "Administrators"):`);
		console.log(`      ${admins.map((r) => r.UserName).join(', ')}`);
	}
	if (perDivisi.length > 0) {
		console.log(`\n   🏢 Divisi user ${apply ? 'yang ditambahkan' : 'yang akan ditambahkan'}:`);
		for (const d of perDivisi) console.log(`      ${String(d.n).padStart(4)}  ${d.Divisi}`);
	}
	if (emptyTemplates.length > 0) {
		console.log('\n   ⚠️  Template menu divisi ini masih kosong — user barunya mulai tanpa menu:');
		for (const d of emptyTemplates) console.log(`      ${String(d.n).padStart(4)}  ${d.Divisi}`);
		console.log('      Isi dulu di Administrator → Divisi → Akses Menu, lalu jalankan --apply.');
	}
	console.log('');
} catch (err) {
	await tx.rollback().catch(() => {});
	console.error(`\n❌ Migrasi dibatalkan, tidak ada perubahan: ${err.message}\n`);
	process.exitCode = 1;
} finally {
	await pool.close();
}
