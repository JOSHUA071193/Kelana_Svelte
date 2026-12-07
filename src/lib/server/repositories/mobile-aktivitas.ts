import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { AktivitasTipe, MobileAktivitas, MobileAktivitasCetak, MobileFile, MobileTanggal } from '$lib/types/mobile-aktivitas';

/**
 * Report › Mobile App › Aktivitas — see $lib/types/mobile-aktivitas. tAbsen1-3 and tbset_user are
 * one list for every member (as in COT); customers, salesmen and teknisi come from the user's
 * member, where COT joined them on the code alone. Deleted rows (date_delete) are left out
 * everywhere, the print included (sp_rpt_mobile_aktivitas kept them).
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
/** Wall-clock 'yyyy-MM-dd HH:mm' (the driver reads datetime as UTC). */
const isoMinute = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 16).replace('T', ' ') : '');
const numOrNull = (v: unknown) => (v == null || v === '' ? null : Number(v));

const LIVE = `b.date_delete IS NULL`;
const COUNT = (tipe: AktivitasTipe) => `(SELECT COUNT(*) FROM dbo.tAbsen2 b WHERE b.AbsenID1 = a.AbsenID1 AND b.TipeTrans = '${tipe}' AND ${LIVE})`;

const TGL_MAP: SqlColumnMap = {
	tgl: 'a.Tgl',
	createdAt: 'a.created_at',
	visit: COUNT('Visit'),
	call: COUNT('Call')
};

/** ReportMobile_01: the days within the saved range. */
export async function listMobileTanggal(range: { tglStart: string; tglEnd: string }, params: PaginationParams): Promise<PaginatedResult<MobileTanggal>> {
	const filter = buildFilterSql(params.filters, TGL_MAP);
	const clauses = ['a.Tgl BETWEEN @tglStart AND @tglEnd', ...filter.clauses];
	const bound: Record<string, unknown> = { tglStart: range.tglStart, tglEnd: range.tglEnd, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`CONVERT(varchar(11), a.Tgl, 106) LIKE @search ESCAPE '\\'`);
	}
	const where = ` WHERE ${clauses.join(' AND ')}`;
	const order = buildOrderBy({ map: TGL_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.Tgl DESC', 'a.AbsenID1 DESC'] });
	const total = Number((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.tAbsen1 a${where}`, bound))[0]?.n ?? 0);
	const pageSize = Math.min(50_000, Math.max(1, params.pageSize || 20));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.AbsenID1, a.Tgl, a.is_open, a.created_at, ${COUNT('Visit')} AS nVisit, ${COUNT('Call')} AS nCall
		 FROM dbo.tAbsen1 a${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map((r) => ({
			id: String(r.AbsenID1),
			tgl: isoDate(r.Tgl),
			isOpen: Number(r.is_open) === 1,
			createdAt: isoMinute(r.created_at),
			visit: Number(r.nVisit ?? 0),
			call: Number(r.nCall ?? 0)
		})),
		total,
		page,
		pageSize,
		totalPages
	};
}

export async function getMobileTanggal(id: number): Promise<{ id: string; tgl: string } | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT AbsenID1, Tgl FROM dbo.tAbsen1 WHERE AbsenID1 = @id`, { id });
	return rows[0] ? { id: String(rows[0].AbsenID1), tgl: isoDate(rows[0].Tgl) } : undefined;
}

/**
 * ReportMobile_03 (Visit, with Foto) / ReportMobile_02 + _04 (Call, with Berkas) of one day. COT's
 * Visit grid listed photos, so a visit without one did not show and one with two showed twice;
 * here it is one row per visit with its photos.
 */
export async function listMobileAktivitas(memberId: number, absenId1: number, tipe: AktivitasTipe): Promise<MobileAktivitas[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT b.AbsenID2, b.UserName, b.CustomerID, c.CustomerName, b.Tgl_Foto, b.Tgl_Foto_out, b.deviasi_loc, b.deviasi_out,
		        b.Tgl_Deskripsi, d.Keterangan AS Judul, b.Deskripsi, b.date_edit
		 FROM dbo.tAbsen2 b
		 LEFT JOIN dbo.mCustomer c ON c.MemberID = @memberId AND c.CustomerID = b.CustomerID
		 LEFT JOIN dbo.mMobileDropdown d ON d.ID = b.JudulID
		 WHERE b.AbsenID1 = @absenId1 AND b.TipeTrans = @tipe AND ${LIVE}
		 ORDER BY b.UserName, ${tipe === 'Visit' ? 'b.Tgl_Foto' : 'b.Tgl_Deskripsi'}, b.AbsenID2`,
		{ memberId, absenId1, tipe }
	);
	const files = await queryWith<Record<string, unknown>>(
		`SELECT f.AbsenID3, f.AbsenID2, f.FileName, f.ContentType, f.Length, f.UserDateInsert
		 FROM dbo.tAbsen3 f JOIN dbo.tAbsen2 b ON b.AbsenID2 = f.AbsenID2
		 WHERE b.AbsenID1 = @absenId1 AND b.TipeTrans = @tipe AND ${LIVE}
		 ORDER BY f.AbsenID3`,
		{ absenId1, tipe }
	);
	const byParent = new Map<string, MobileFile[]>();
	for (const f of files) {
		const key = String(f.AbsenID2);
		const list = byParent.get(key) ?? [];
		list.push({ id: String(f.AbsenID3), fileName: s(f.FileName), contentType: s(f.ContentType), length: Number(f.Length ?? 0), uploadedAt: isoMinute(f.UserDateInsert) });
		byParent.set(key, list);
	}
	return rows.map((r) => ({
		id: String(r.AbsenID2),
		userName: s(r.UserName),
		customerId: s(r.CustomerID),
		customerName: s(r.CustomerName),
		tglFoto: isoMinute(r.Tgl_Foto),
		tglFotoOut: isoMinute(r.Tgl_Foto_out),
		deviasi: numOrNull(r.deviasi_loc),
		deviasiOut: numOrNull(r.deviasi_out),
		tglDeskripsi: isoMinute(r.Tgl_Deskripsi),
		judul: s(r.Judul),
		deskripsi: s(r.Deskripsi),
		dateEdit: isoMinute(r.date_edit),
		files: byParent.get(String(r.AbsenID2)) ?? []
	}));
}

/** A photo / berkas (AbsenBlobHandler, CallBlobHandler); its path always comes from the row. */
export async function getMobileAktivitasFile(id: number): Promise<{ filePath: string; fileName: string; contentType: string } | undefined> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT f.FilePath, f.FileName, f.ContentType FROM dbo.tAbsen3 f JOIN dbo.tAbsen2 b ON b.AbsenID2 = f.AbsenID2
		 WHERE f.AbsenID3 = @id AND ${LIVE}`,
		{ id }
	);
	const r = rows[0];
	return r && s(r.FilePath) ? { filePath: s(r.FilePath), fileName: s(r.FileName), contentType: s(r.ContentType) } : undefined;
}

/**
 * sp_rpt_mobile_aktivitas, done here: the SP had no ORDER BY (its groups by Nama Karyawan could
 * split), kept deleted rows and joined customers / salesmen / teknisi across members. A user
 * linked to neither is grouped under the user name rather than a blank name.
 */
export async function listMobileAktivitasCetak(memberId: number, tipe: AktivitasTipe, range: { tglStart: string; tglEnd: string }): Promise<MobileAktivitasCetak[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.Tgl, k.NamaKaryawan, c.CustomerName, b.deviasi_loc, b.Tgl_Deskripsi, b.Tgl_Foto, b.Tgl_Foto_out, g.Keterangan AS Kategori, b.Deskripsi
		 FROM dbo.tAbsen1 a
		 JOIN dbo.tAbsen2 b ON b.AbsenID1 = a.AbsenID1
		 LEFT JOIN dbo.tbset_user u ON u.username = b.UserName
		 LEFT JOIN dbo.mSalesman sm ON sm.MemberID = @memberId AND sm.SalesmanID = u.SalesmanID
		 LEFT JOIN dbo.mTeknisi t ON t.MemberID = @memberId AND t.TeknisiID = u.TeknisiID
		 LEFT JOIN dbo.mCustomer c ON c.MemberID = @memberId AND c.CustomerID = b.CustomerID
		 LEFT JOIN dbo.mMobileDropdown g ON g.ID = b.JudulID
		 CROSS APPLY (SELECT COALESCE(CASE WHEN u.SalesmanID IS NOT NULL THEN sm.NamaSalesman ELSE t.NamaTeknisi END, b.UserName) AS NamaKaryawan) k
		 WHERE a.Tgl BETWEEN @tglStart AND @tglEnd AND b.TipeTrans = @tipe AND ${LIVE}
		 ORDER BY k.NamaKaryawan, a.Tgl, ${tipe === 'Visit' ? 'b.Tgl_Foto' : 'b.Tgl_Deskripsi'}, b.AbsenID2`,
		{ memberId, tipe, tglStart: range.tglStart, tglEnd: range.tglEnd }
	);
	return rows.map((r) => ({
		tglRencana: isoDate(r.Tgl),
		namaKaryawan: s(r.NamaKaryawan),
		customerName: s(r.CustomerName),
		deviasi: numOrNull(r.deviasi_loc),
		tglDeskripsi: isoMinute(r.Tgl_Deskripsi),
		tglFoto: isoMinute(r.Tgl_Foto),
		tglFotoOut: isoMinute(r.Tgl_Foto_out),
		kategori: s(r.Kategori),
		deskripsi: s(r.Deskripsi)
	}));
}
