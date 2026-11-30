import crypto from 'node:crypto';
import { promisify } from 'node:util';

/**
 * Password hashing for the new user tables.
 *
 * Uses `scrypt` from Node's built-in crypto — deliberately not bcrypt/argon2, which ship
 * as native modules that are awkward to build and deploy on Windows/IIS. scrypt is memory-hard
 * and is what Node itself recommends for password storage, so it needs no dependency at all.
 *
 * The stored value is one self-describing string, so the database only needs a single
 * `PasswordHash` column — no separate salt column, and the parameters travel with the hash
 * so they can be raised later without invalidating existing passwords:
 *
 *     scrypt$16384$8$1$<salt-base64>$<hash-base64>
 *      alg    N    r p
 */

const scrypt = promisify(crypto.scrypt) as (
	password: string | Buffer,
	salt: string | Buffer,
	keylen: number,
	options: crypto.ScryptOptions
) => Promise<Buffer>;

// N=16384 (2^14), r=8, p=1 — the parameters Node documents as a sensible interactive default.
const PARAMS = { N: 16_384, r: 8, p: 1 };
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;

// scrypt needs maxmem raised above the 32MB default: roughly 128 * N * r bytes are required.
const MAX_MEM = 128 * PARAMS.N * PARAMS.r * 2;

export async function hashPassword(password: string): Promise<string> {
	const salt = crypto.randomBytes(SALT_LENGTH);
	const derived = await scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, {
		...PARAMS,
		maxmem: MAX_MEM
	});
	return [
		'scrypt',
		PARAMS.N,
		PARAMS.r,
		PARAMS.p,
		salt.toString('base64'),
		derived.toString('base64')
	].join('$');
}

/**
 * Accounts migrated from the old ASP.NET app (scripts/db-migrate-users.mjs) arrive with the
 * SqlMembershipProvider hash copied as-is, so people keep their old password:
 *
 *     aspnet-sha1$<salt-base64>$<hash-base64>
 *
 * The old provider hashed the UTF-16LE password bytes with a 16-byte salt — either plain
 * SHA1(salt || password) or, depending on the old web.config's hashAlgorithmType/machineKey,
 * HMACSHA1 keyed with the salt repeated out to 64 bytes. Both give the 20-byte digest found
 * in aspnet_Membership, so both are accepted. `needsRehash` is true for this format, so the
 * first successful login here replaces it with scrypt.
 */
function verifyAspnetSha1(password: string, saltB64: string, hashB64: string): boolean {
	const salt = Buffer.from(saltB64, 'base64');
	const expected = Buffer.from(hashB64, 'base64');
	if (salt.length === 0 || expected.length !== 20) return false;

	// .NET never normalised the password, so neither do we here.
	const pass = Buffer.from(password, 'utf16le');

	const plain = crypto.createHash('sha1').update(Buffer.concat([salt, pass])).digest();
	if (crypto.timingSafeEqual(plain, expected)) return true;

	const key = Buffer.alloc(64);
	for (let i = 0; i < key.length; i += salt.length) salt.copy(key, i);
	const keyed = crypto.createHmac('sha1', key).update(pass).digest();
	return crypto.timingSafeEqual(keyed, expected);
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	if (!password || !stored) return false;

	const parts = stored.split('$');
	if (parts.length === 3 && parts[0] === 'aspnet-sha1') {
		return verifyAspnetSha1(password, parts[1], parts[2]);
	}
	if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

	const [, nRaw, rRaw, pRaw, saltB64, hashB64] = parts;
	const N = Number(nRaw);
	const r = Number(rRaw);
	const p = Number(pRaw);
	if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;

	let expected: Buffer;
	let salt: Buffer;
	try {
		expected = Buffer.from(hashB64, 'base64');
		salt = Buffer.from(saltB64, 'base64');
	} catch {
		return false;
	}
	if (expected.length === 0 || salt.length === 0) return false;

	const derived = await scrypt(password.normalize('NFKC'), salt, expected.length, {
		N,
		r,
		p,
		maxmem: 128 * N * r * 2
	});

	// Lengths always match here (we derive to `expected.length`), so this is safe to call.
	return crypto.timingSafeEqual(derived, expected);
}

/**
 * True when a stored hash was produced with weaker parameters than we now use — lets a
 * future login re-hash the password transparently after a successful verify.
 */
export function needsRehash(stored: string): boolean {
	const parts = stored.split('$');
	if (parts.length !== 6 || parts[0] !== 'scrypt') return true;
	return Number(parts[1]) < PARAMS.N || Number(parts[2]) < PARAMS.r || Number(parts[3]) < PARAMS.p;
}

export const PASSWORD_MIN_LENGTH = 5;

/**
 * The one password-strength rule, shared by every place a password gets set: a new user, an
 * existing user's password (admin), and a user's own password change. Returns the message to
 * show, or `null` when the password is acceptable.
 */
export function validatePasswordStrength(password: string): string | null {
	if (password.length < PASSWORD_MIN_LENGTH) {
		return `Password minimal ${PASSWORD_MIN_LENGTH} karakter.`;
	}
	if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
		return 'Password harus mengandung huruf dan angka.';
	}
	return null;
}
