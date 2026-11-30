/**
 * Summary Sales Order — processed, not-cancelled SOs per salesman and customer, ordered against
 * sent, as a pivot (`$lib/pivot/reports` → sumso, with the old cross-tabs as built-in layouts), and
 * each salesman's monthly target against what they sold (Achievement). Replaces the old
 * `SummarySalesOrder.aspx` and `Report_SumSOSalesman.aspx`. A user sees their own salesman and the
 * ones under it unless they may see every salesman (see `$lib/server/services/salesman-scope`).
 */

export type SummarySoTab = 'summary' | 'achievement';

/** One salesman's target against the month's ordered value (old "Achievement"). */
export interface SummarySoAchievement {
	id: string;
	group: string;
	salesman: string;
	/** YYYY-MM. */
	period: string;
	target: number;
	/** Ordered value (sd_SO2.total), as the old procedure counted it. */
	realisation: number;
	/** realisation / target, %; null without a target. */
	achievement: number | null;
	/** realisation − target. */
	gap: number;
}

export interface SummarySoSummary {
	/** Salesmen with a target or a sale in the year. */
	salesmen: number;
	target: number;
	realisation: number;
	/** The user sees every salesman (otherwise only theirs and the ones under it). */
	allSalesmen: boolean;
	readAt: string;
}
