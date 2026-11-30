import sql from 'mssql';
import { env } from '$env/dynamic/private';

/**
 * SQL Server connection pool, shared across the whole server process.
 *
 * Uses `$env/dynamic/private` (read at RUNTIME) rather than `$env/static/private`
 * (baked in at BUILD time) on purpose: the app is built on a dev machine and the
 * built output is copied to the IIS server, so credentials must come from the
 * server's own environment (the `<environmentVariable>` entries in web.config),
 * never from whatever was set on the machine that ran the build.
 *
 * The pool is created lazily on first query and then reused. It is NOT assumed to
 * be self-healing: when a connection to the server drops silently (NAT/VPN idle
 * cull, a host shared with the legacy app), `mssql`/`tarn` can wedge — dead
 * connections never get released, the pool hits `max`, and every later request
 * waits forever. So we recover explicitly: the pool `error` event and any query
 * that fails with a connection-shaped error drop the pool, and the next call
 * rebuilds it. One transparent retry hides a single mid-flight drop.
 */

// Survive dev HMR: Vite re-evaluates this module on server-file changes, which
// would otherwise orphan the previous pool's sockets. Stash it on globalThis.
const globalStore = globalThis as typeof globalThis & {
	__kelanaDbPool?: sql.ConnectionPool | null;
	__kelanaDbConnecting?: Promise<sql.ConnectionPool> | null;
};

function readConfig(): sql.config {
	const server = env.DB_SERVER;
	const database = env.DB_DATABASE;
	const user = env.DB_USER;
	const password = env.DB_PASSWORD;

	const missing = [
		['DB_SERVER', server],
		['DB_DATABASE', database],
		['DB_USER', user],
		['DB_PASSWORD', password]
	]
		.filter(([, value]) => !value)
		.map(([name]) => name);

	if (missing.length > 0) {
		throw new Error(
			`Konfigurasi database belum lengkap. Environment variable berikut belum diisi: ${missing.join(', ')}`
		);
	}

	return {
		server: server!,
		database: database!,
		user: user!,
		password: password!,
		port: env.DB_PORT ? Number(env.DB_PORT) : 1433,
		options: {
			// On-prem SQL Server usually has a self-signed cert; both are overridable
			// per-environment so this can be tightened without touching code.
			encrypt: env.DB_ENCRYPT ? env.DB_ENCRYPT === 'true' : false,
			trustServerCertificate: env.DB_TRUST_CERT ? env.DB_TRUST_CERT === 'true' : true,
			enableArithAbort: true
		},
		pool: {
			max: env.DB_POOL_MAX ? Number(env.DB_POOL_MAX) : 10,
			min: 0,
			idleTimeoutMillis: 30_000,
			// Reject fast when the pool is wedged instead of hanging the request.
			acquireTimeoutMillis: 15_000
		},
		connectionTimeout: 15_000,
		// Kept short so a query on a half-dead socket fails and gets retried on a
		// fresh pool rather than sitting until the OS gives up.
		requestTimeout: 20_000
	};
}

/** Drop the current pool so the next `getPool()` rebuilds it. Safe to call repeatedly. */
function resetPool(reason: string): void {
	const dead = globalStore.__kelanaDbPool;
	globalStore.__kelanaDbPool = null;
	globalStore.__kelanaDbConnecting = null;
	if (dead) {
		console.error(`[db] dropping pool: ${reason}`);
		dead.close().catch(() => {
			/* already broken — nothing useful to do */
		});
	}
}

/** Returns the shared pool, opening it on first use. Concurrent callers share one connect. */
export async function getPool(): Promise<sql.ConnectionPool> {
	const existing = globalStore.__kelanaDbPool;
	if (existing?.connected && !existing.connecting) return existing;
	if (globalStore.__kelanaDbConnecting) return globalStore.__kelanaDbConnecting;

	const connecting = (async () => {
		const created = new sql.ConnectionPool(readConfig());
		// Without a handler an idle-connection error would crash the whole process.
		// It also means the pool is broken, so drop it — the next call rebuilds.
		created.on('error', (err) => {
			console.error('[db] pool error:', err.message);
			if (globalStore.__kelanaDbPool === created) resetPool('pool emitted error');
		});
		await created.connect();
		globalStore.__kelanaDbPool = created;
		globalStore.__kelanaDbConnecting = null;
		return created;
	})();
	globalStore.__kelanaDbConnecting = connecting;

	try {
		return await connecting;
	} catch (err) {
		resetPool('initial connect failed');
		throw err;
	}
}

const reportStore = globalThis as typeof globalThis & { __kelanaReportPool?: Promise<sql.ConnectionPool> | null };

/**
 * A second, small pool for reports that stream a large result (the Report Analisis loads). The
 * shared pool's 20-second request timeout is right for ordinary screens, but a month of Sales
 * Order lines takes longer than that to arrive; this one allows ten minutes, like the old app's
 * `commandTimeout`. Kept apart so a slow report can't hold the connections ordinary screens use.
 */
export async function getReportPool(): Promise<sql.ConnectionPool> {
	if (!reportStore.__kelanaReportPool) {
		const pool = new sql.ConnectionPool({
			...readConfig(),
			requestTimeout: 600_000,
			pool: { max: 2, min: 0, idleTimeoutMillis: 60_000, acquireTimeoutMillis: 15_000 }
		});
		pool.on('error', (err) => {
			console.error('[db] report pool error:', err.message);
			reportStore.__kelanaReportPool = null;
		});
		reportStore.__kelanaReportPool = pool.connect().catch((err) => {
			reportStore.__kelanaReportPool = null;
			throw err;
		});
	}
	return reportStore.__kelanaReportPool;
}

/** A dropped/timed-out connection — worth one retry on a fresh pool. A real SQL error is not. */
function isConnectionError(err: unknown): boolean {
	const e = err as { code?: string; name?: string; message?: string };
	if (e?.code && ['ETIMEOUT', 'ESOCKET', 'ECONNCLOSED', 'ECONNRESET', 'ENOTOPEN'].includes(e.code)) {
		return true;
	}
	if (e?.name === 'ConnectionError') return true;
	return /timed out for an unknown reason|Connection is closed|Connection not yet open/i.test(
		e?.message ?? ''
	);
}

/**
 * Runs `exec` against a pool request, rebuilding the pool and retrying once if the
 * first attempt fails because the connection (not the SQL) was bad.
 */
async function run<T>(exec: (request: sql.Request) => Promise<sql.IResult<T>>): Promise<T[]> {
	let lastErr: unknown;
	for (let attempt = 0; attempt < 2; attempt++) {
		const pool = await getPool();
		try {
			const result = await exec(pool.request());
			return result.recordset;
		} catch (err) {
			lastErr = err;
			if (attempt === 0 && isConnectionError(err)) {
				resetPool(err instanceof Error ? err.message : String(err));
				continue;
			}
			throw err;
		}
	}
	throw lastErr;
}

/**
 * The write-side counterpart of {@link run}: opens a transaction, hands it to `work`,
 * and commits — rebuilding the pool and retrying once when the *connection* (not the
 * SQL) was bad. Retrying is safe precisely because a failed attempt never reached
 * `commit()`, so there is nothing half-applied to replay over.
 *
 *   await runTx(async (tx) => {
 *     const req = new sql.Request(tx);
 *     ...
 *   });
 */
export async function runTx<T>(work: (tx: sql.Transaction) => Promise<T>): Promise<T> {
	let lastErr: unknown;
	for (let attempt = 0; attempt < 2; attempt++) {
		const pool = await getPool();
		const tx = new sql.Transaction(pool);
		let begun = false;
		try {
			await tx.begin();
			begun = true;
			const result = await work(tx);
			await tx.commit();
			return result;
		} catch (err) {
			lastErr = err;
			if (begun) {
				await tx.rollback().catch(() => {
					/* connection is already gone — nothing useful to do */
				});
			}
			if (attempt === 0 && isConnectionError(err)) {
				resetPool(err instanceof Error ? err.message : String(err));
				continue;
			}
			throw err;
		}
	}
	throw lastErr;
}

/** Runs a parameterless query. For anything with user input use `queryWith` instead. */
export async function query<T>(text: string): Promise<T[]> {
	return run<T>((request) => request.query<T>(text));
}

/**
 * Runs a parameterised query — always prefer this over string-concatenating values
 * into SQL, which is how injection bugs get in.
 *
 *   queryWith<Product>('SELECT * FROM Produk WHERE Kode = @kode', { kode: 'PRD-001' })
 */
export async function queryWith<T>(text: string, params: Record<string, unknown>): Promise<T[]> {
	return run<T>((request) => {
		for (const [name, value] of Object.entries(params)) {
			request.input(name, value);
		}
		return request.query<T>(text);
	});
}

export interface DbHealth {
	ok: boolean;
	server?: string;
	database?: string;
	version?: string;
	error?: string;
}

/**
 * Read-only connectivity probe — confirms we can reach the server and which
 * database/login we actually landed on. Safe to call against production.
 */
export async function checkConnection(): Promise<DbHealth> {
	try {
		const rows = await query<{ version: string; db: string; login: string }>(
			`SELECT @@VERSION AS version, DB_NAME() AS db, SUSER_SNAME() AS login`
		);
		const row = rows[0];
		return {
			ok: true,
			server: `${env.DB_SERVER}${env.DB_PORT ? `:${env.DB_PORT}` : ''} (login: ${row?.login})`,
			database: row?.db,
			// First line only — @@VERSION is a multi-line blob.
			version: row?.version?.split('\n')[0]?.trim()
		};
	} catch (err) {
		return { ok: false, error: err instanceof Error ? err.message : String(err) };
	}
}

export { sql };
