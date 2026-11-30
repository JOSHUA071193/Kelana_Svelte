import { queryWith } from '$lib/server/db';
import type { DashboardData, DashboardMonth } from '$lib/types/dashboard';

/**
 * Dashboard figures, defined the way the old reports define them:
 *
 * - Sales value = sum of tSalesOrder2.Netto per SO, only SO whose customer exists
 *   (INNER JOIN mCustomer), no status filter — as `sp_rpt_sales_daftar_SO` (Daftar Sales Order).
 *   tSalesOrder1.StatusProses (0/2/9) is not interpreted: its meaning isn't documented. SO not yet
 *   numbered (OrderID '-', StatusProses 0) are counted too — decided 2026-11-30 to match COT.
 * - Surat Jalan = tSJ1 rows whose OrderID starts with 'SJ' ('RT' is a return), excluding
 *   StatusKembali 'B' (batal), as `sp_retrieve_sj1` / `sp_retrieve_sj1_batal`.
 * - PO berjalan = tPurchaseOrder1 with StatusProses 1 (processed; 0 is still being entered)
 *   and StatusSelesai 0 (not closed via Closing Purchase Order).
 *
 * "This month" is the database server's month (GETDATE()), not the browser's.
 */

const SO_FROM = `FROM dbo.tSalesOrder1 a
	INNER JOIN dbo.mCustomer b ON a.MemberID = b.MemberID AND a.CustomerID = b.CustomerID
	LEFT JOIN (SELECT SalesOrderID1, SUM(ISNULL(Netto, 0)) AS Netto FROM dbo.tSalesOrder2 GROUP BY SalesOrderID1) h
	       ON h.SalesOrderID1 = a.SalesOrderID1`;

const n = (v: unknown) => Number(v ?? 0);
const iso = (v: unknown) => (v ? new Date(v as string | Date).toISOString().slice(0, 10) : null);

export async function getDashboard(memberId: number): Promise<DashboardData> {
	const p = { memberId };

	const [periods, sj, po, counts, monthly, recent, top] = await Promise.all([
		queryWith<Record<string, unknown>>(
			`DECLARE @m0 date = DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1);
			 DECLARE @m1 date = DATEADD(month, -1, @m0), @y0 date = DATEFROMPARTS(YEAR(GETDATE()), 1, 1);
			 SELECT CONVERT(char(10), GETDATE(), 23) AS today,
			   SUM(CASE WHEN a.Tgl >= @m0 THEN ISNULL(h.Netto, 0) END) AS nettoThis,
			   COUNT(CASE WHEN a.Tgl >= @m0 THEN 1 END) AS soThis,
			   SUM(CASE WHEN a.Tgl >= @m1 AND a.Tgl < @m0 THEN ISNULL(h.Netto, 0) END) AS nettoLast,
			   COUNT(CASE WHEN a.Tgl >= @m1 AND a.Tgl < @m0 THEN 1 END) AS soLast,
			   SUM(CASE WHEN a.Tgl >= @y0 THEN ISNULL(h.Netto, 0) END) AS nettoYtd,
			   COUNT(CASE WHEN a.Tgl >= @y0 THEN 1 END) AS soYtd
			 ${SO_FROM}
			 -- From whichever comes first: 1 January, or the first of last month (in January that is December).
			 WHERE a.MemberID = @memberId AND a.Tgl >= CASE WHEN @m1 < @y0 THEN @m1 ELSE @y0 END`,
			p
		),
		queryWith<{ thisMonth: number; lastMonth: number }>(
			`DECLARE @m0 date = DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1);
			 DECLARE @m1 date = DATEADD(month, -1, @m0);
			 SELECT COUNT(CASE WHEN Tgl >= @m0 THEN 1 END) AS thisMonth,
			        COUNT(CASE WHEN Tgl >= @m1 AND Tgl < @m0 THEN 1 END) AS lastMonth
			 FROM dbo.tSJ1
			 WHERE MemberID = @memberId AND LEFT(OrderID, 2) = 'SJ' AND ISNULL(StatusKembali, '') <> 'B' AND Tgl >= @m1`,
			p
		),
		queryWith<{ cnt: number; oldest: Date | null }>(
			`SELECT COUNT(*) AS cnt, MIN(Tgl) AS oldest FROM dbo.tPurchaseOrder1
			 WHERE MemberID = @memberId AND StatusProses = 1 AND ISNULL(StatusSelesai, 0) = 0`,
			p
		),
		queryWith<{ customerAktif: number; barangAktif: number; supplier: number }>(
			`SELECT (SELECT COUNT(*) FROM dbo.mCustomer WHERE MemberID = @memberId AND ISNULL(StatusAktif, 0) = 1) AS customerAktif,
			        (SELECT COUNT(*) FROM dbo.mProduk WHERE MemberID = @memberId AND TipeBarang = 'BJ' AND ISNULL(StatusAktif, 0) = 1) AS barangAktif,
			        (SELECT COUNT(*) FROM dbo.mSupplier WHERE MemberID = @memberId) AS supplier`,
			p
		),
		queryWith<{ y: number; m: number; soCount: number; netto: number }>(
			`DECLARE @from date = DATEADD(month, -11, DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1));
			 SELECT YEAR(a.Tgl) AS y, MONTH(a.Tgl) AS m, COUNT(*) AS soCount, SUM(ISNULL(h.Netto, 0)) AS netto
			 ${SO_FROM}
			 WHERE a.MemberID = @memberId AND a.Tgl >= @from
			 GROUP BY YEAR(a.Tgl), MONTH(a.Tgl)`,
			p
		),
		queryWith<Record<string, unknown>>(
			`SELECT TOP 8 a.SalesOrderID1, a.OrderID, a.Tgl, b.CustomerName, c.NamaSalesman, ISNULL(h.Netto, 0) AS Netto
			 ${SO_FROM}
			 LEFT JOIN dbo.mSalesman c ON a.MemberID = c.MemberID AND a.SalesmanID = c.SalesmanID
			 WHERE a.MemberID = @memberId
			 ORDER BY a.Tgl DESC, a.SalesOrderID1 DESC`,
			p
		),
		queryWith<Record<string, unknown>>(
			`DECLARE @from date = DATEADD(month, -11, DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1));
			 SELECT TOP 5 a.CustomerID, MAX(b.CustomerName) AS CustomerName, COUNT(*) AS soCount, SUM(ISNULL(h.Netto, 0)) AS Netto
			 ${SO_FROM}
			 WHERE a.MemberID = @memberId AND a.Tgl >= @from
			 GROUP BY a.CustomerID
			 ORDER BY SUM(ISNULL(h.Netto, 0)) DESC`,
			p
		)
	]);

	const per = periods[0] ?? {};
	const today = String(per.today ?? new Date().toISOString().slice(0, 10));

	// Every one of the last 12 months, a month without SO included as 0 (not skipped).
	const [ty, tm] = today.split('-').map(Number);
	const byKey = new Map(monthly.map((r) => [`${r.y}-${String(r.m).padStart(2, '0')}`, r]));
	const months: DashboardMonth[] = [];
	for (let i = 11; i >= 0; i--) {
		const d = new Date(Date.UTC(ty, tm - 1 - i, 1));
		const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
		const r = byKey.get(key);
		months.push({ month: key, soCount: n(r?.soCount), netto: n(r?.netto) });
	}

	return {
		today,
		salesThisMonth: { netto: n(per.nettoThis), soCount: n(per.soThis) },
		salesLastMonth: { netto: n(per.nettoLast), soCount: n(per.soLast) },
		salesYtd: { netto: n(per.nettoYtd), soCount: n(per.soYtd) },
		sjThisMonth: n(sj[0]?.thisMonth),
		sjLastMonth: n(sj[0]?.lastMonth),
		poOpen: { count: n(po[0]?.cnt), oldest: iso(po[0]?.oldest) },
		counts: {
			customerAktif: n(counts[0]?.customerAktif),
			barangAktif: n(counts[0]?.barangAktif),
			supplier: n(counts[0]?.supplier)
		},
		monthly: months,
		recentSo: recent.map((r) => ({
			id: String(r.SalesOrderID1),
			orderId: String(r.OrderID ?? '').trim(),
			tgl: iso(r.Tgl) ?? '',
			customer: String(r.CustomerName ?? '').trim(),
			salesman: String(r.NamaSalesman ?? '').trim(),
			netto: n(r.Netto)
		})),
		topCustomers: top.map((r) => ({
			customerId: String(r.CustomerID ?? '').trim(),
			customer: String(r.CustomerName ?? '').trim(),
			soCount: n(r.soCount),
			netto: n(r.Netto)
		}))
	};
}
