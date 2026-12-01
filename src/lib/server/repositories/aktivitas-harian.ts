import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { Aktivitas, AktivitasOption } from '$lib/types/aktivitas-harian';

/**
 * Aktivitas Harian — see $lib/types/aktivitas-harian. Rows are the member's open entries made by
 * the user (the old grid's `CreatedBy = @BusinessRules_UserName`).
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');

/** ddw_mSalesman: the member's active salesmen. */
export async function listSalesmen(memberId: number): Promise<AktivitasOption[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT SalesmanID, NamaSalesman FROM dbo.mSalesman WHERE MemberID = @memberId AND StatusAktif = 1 ORDER BY NamaSalesman`,
		{ memberId }
	);
	return rows.map((r) => ({ value: s(r.SalesmanID), label: s(r.NamaSalesman) }));
}

/** ddw_mCustomer: the member's active customers. */
export async function listCustomers(memberId: number): Promise<AktivitasOption[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT CustomerID, CustomerName FROM dbo.mCustomer WHERE MemberID = @memberId AND StatusAktif = 1 ORDER BY CustomerName, CustomerID`,
		{ memberId }
	);
	return rows.map((r) => ({ value: s(r.CustomerID), label: s(r.CustomerName) }));
}

/** The salesman linked to the login (aspnet_Users.SalesmanID), when it is one of the member's. */
export async function getLinkedSalesman(memberId: number, user: string): Promise<AktivitasOption | null> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT m.SalesmanID, m.NamaSalesman FROM dbo.aspnet_Users u
		 INNER JOIN dbo.mSalesman m ON m.MemberID = @memberId AND m.SalesmanID = u.SalesmanID
		 WHERE u.UserName = @user`,
		{ memberId, user }
	);
	return rows[0] ? { value: s(rows[0].SalesmanID), label: s(rows[0].NamaSalesman) } : null;
}

export async function salesmanExists(memberId: number, salesmanId: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.mSalesman WHERE MemberID = @memberId AND SalesmanID = @salesmanId AND StatusAktif = 1`, {
		memberId,
		salesmanId
	});
	return n(rows[0]?.n) > 0;
}

export async function customerExists(memberId: number, customerId: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.mCustomer WHERE MemberID = @memberId AND CustomerID = @customerId AND StatusAktif = 1`, {
		memberId,
		customerId
	});
	return n(rows[0]?.n) > 0;
}

const FROM = `FROM dbo.tAktivitasHarian a
	LEFT JOIN dbo.mCustomer b ON b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID
	LEFT JOIN dbo.mSalesman c ON c.MemberID = a.MemberID AND c.SalesmanID = a.SalesmanID
	WHERE a.MemberID = @memberId AND a.StatusProses = 0 AND a.created_by = @user`;

const COLUMN_MAP: SqlColumnMap = {
	tgl: 'a.Tgl',
	customerName: 'b.CustomerName',
	namaSalesman: 'c.NamaSalesman',
	judul: 'a.Judul',
	createdAt: 'a.created_at',
	createdBy: 'a.created_by'
};
const SEARCH = ['b.CustomerName', 'c.NamaSalesman', 'a.Judul', 'a.FileName'];

const SELECT = `a.LineID, a.Tgl, a.SalesmanID, c.NamaSalesman, a.CustomerID, b.CustomerName, a.Judul, CAST(a.Deskripsi AS nvarchar(max)) AS Deskripsi,
	a.FileName, a.ContentType, a.Length, a.created_at, a.created_by`;

function mapRow(r: Record<string, unknown>): Aktivitas {
	return {
		id: String(r.LineID),
		tgl: isoDate(r.Tgl),
		salesmanId: s(r.SalesmanID),
		namaSalesman: s(r.NamaSalesman),
		customerId: s(r.CustomerID),
		customerName: s(r.CustomerName),
		judul: s(r.Judul),
		deskripsi: r.Deskripsi == null ? '' : String(r.Deskripsi),
		fileName: s(r.FileName),
		contentType: s(r.ContentType),
		length: n(r.Length),
		createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : '',
		createdBy: s(r.created_by)
	};
}

/** tSalesAktivitasHarian1/2 grid1. */
export async function listAktivitas(memberId: number, user: string, params: PaginationParams): Promise<PaginatedResult<Aktivitas>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, user, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.Tgl DESC', 'a.LineID DESC'] });
	const total = n((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 20));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapRow), total, page, pageSize, totalPages };
}

/** One of the user's open entries, or undefined. */
export async function getAktivitas(memberId: number, user: string, id: number): Promise<Aktivitas | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND a.LineID = @id`, { memberId, user, id });
	return rows[0] ? mapRow(rows[0]) : undefined;
}

/** The attachment of one of the member's entries (any status, any author), for the file route. */
export async function getBerkas(memberId: number, id: number): Promise<{ fileName: string; contentType: string } | undefined> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT FileName, ContentType FROM dbo.tAktivitasHarian WHERE MemberID = @memberId AND LineID = @id AND FileName IS NOT NULL AND FileName <> ''`,
		{ memberId, id }
	);
	return rows[0] ? { fileName: s(rows[0].FileName), contentType: s(rows[0].ContentType) } : undefined;
}

export interface AktivitasValues {
	tgl: string;
	salesmanId: string;
	customerId: string;
	judul: string;
	deskripsi: string;
}

/** New — the old `New` rule: entered now by the user, StatusProses 0. */
export async function insertAktivitas(memberId: number, user: string, v: AktivitasValues): Promise<string> {
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.tAktivitasHarian (MemberID, Tgl, SalesmanID, CustomerID, Judul, Deskripsi, created_at, created_by, StatusProses)
		 OUTPUT INSERTED.LineID INTO @out
		 VALUES (@memberId, @tgl, @salesmanId, @customerId, @judul, @deskripsi, GETDATE(), @user, 0);
		 SELECT id FROM @out;`,
		{ memberId, user, ...v }
	);
	return String(rows[0].id);
}

export async function updateAktivitas(memberId: number, user: string, id: number, v: AktivitasValues): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.tAktivitasHarian SET Tgl = @tgl, SalesmanID = @salesmanId, CustomerID = @customerId, Judul = @judul, Deskripsi = @deskripsi
		 WHERE MemberID = @memberId AND LineID = @id AND StatusProses = 0 AND created_by = @user;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, id, ...v }
	);
	return n(rows[0]?.affected) > 0;
}

/** Record the attachment (or clear it with nulls). */
export async function setBerkas(memberId: number, id: number, file: { fileName: string; contentType: string; length: number } | null): Promise<void> {
	await queryWith(
		`UPDATE dbo.tAktivitasHarian SET FileName = @fileName, ContentType = @contentType, Length = @length WHERE MemberID = @memberId AND LineID = @id`,
		{ memberId, id, fileName: file?.fileName ?? null, contentType: file?.contentType ?? null, length: file?.length ?? null }
	);
}

export async function deleteAktivitas(memberId: number, user: string, id: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`DELETE FROM dbo.tAktivitasHarian WHERE MemberID = @memberId AND LineID = @id AND StatusProses = 0 AND created_by = @user;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, id }
	);
	return n(rows[0]?.affected) > 0;
}

/** "Proses": the entry is done (StatusProses 1) and leaves the list. */
export async function prosesAktivitas(memberId: number, user: string, id: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.tAktivitasHarian SET StatusProses = 1 WHERE MemberID = @memberId AND LineID = @id AND StatusProses = 0 AND created_by = @user;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, id }
	);
	return n(rows[0]?.affected) > 0;
}
