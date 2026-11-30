<script lang="ts">
	import { formatNumber } from '$lib/format';
	import type { DashboardMonth } from '$lib/types/dashboard';

	/**
	 * One series — sales value per month — so no legend: the card title names it. Bars follow the
	 * dataviz mark spec: <= 24px, 4px rounded data-end, square at the baseline, hairline grid,
	 * a tooltip per bar (hover and keyboard), and the same numbers in a table.
	 */
	let { months }: { months: DashboardMonth[] } = $props();

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
	const label = (key: string) => {
		const [y, m] = key.split('-').map(Number);
		return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
	};
	const longLabel = (key: string) => {
		const [y, m] = key.split('-').map(Number);
		return `${MONTHS[m - 1]} ${y}`;
	};
	const compact = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });

	const W = 720;
	const H = 240;
	const pad = { top: 16, right: 8, bottom: 28, left: 52 };
	const plotW = W - pad.left - pad.right;
	const plotH = H - pad.top - pad.bottom;

	/** Clean ticks: 1, 2 or 5 × 10ⁿ, four or five of them up to the max. */
	const ticks = $derived.by(() => {
		const max = Math.max(0, ...months.map((m) => m.netto));
		if (max === 0) return [0];
		const raw = max / 4;
		const mag = 10 ** Math.floor(Math.log10(raw));
		const step = [1, 2, 5, 10].map((f) => f * mag).find((s) => s >= raw) ?? 10 * mag;
		const out: number[] = [];
		for (let v = 0; v <= max + step * 0.001; v += step) out.push(v);
		if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
		return out;
	});
	const top = $derived(ticks[ticks.length - 1] || 1);
	const y = (v: number) => pad.top + plotH - (v / top) * plotH;

	const slot = $derived(plotW / Math.max(1, months.length));
	const barW = $derived(Math.min(24, slot * 0.6));

	/** Bar path: 4px rounded top corners, square at the baseline. Zero draws nothing. */
	function barPath(x: number, v: number): string {
		const h = (v / top) * plotH;
		if (h <= 0) return '';
		const r = Math.min(4, h, barW / 2);
		const yTop = pad.top + plotH - h;
		const base = pad.top + plotH;
		return `M${x},${base} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + barW - r} Q${x + barW},${yTop} ${x + barW},${yTop + r} V${base} Z`;
	}

	let active = $state<number | null>(null);
	let showTable = $state(false);
	const tip = $derived(active === null ? null : months[active]);
	const tipX = $derived(active === null ? 0 : ((pad.left + slot * active + slot / 2) / W) * 100);
</script>

<div class="relative">
	<svg viewBox={`0 0 ${W} ${H}`} class="h-auto w-full" role="img" aria-label="Nilai penjualan per bulan, 12 bulan terakhir">
		{#each ticks as t (t)}
			<line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} class="stroke-border" stroke-width="1" />
			<text x={pad.left - 8} y={y(t)} dy="0.32em" text-anchor="end" class="fill-muted-foreground text-[11px]">
				{t === 0 ? '0' : compact.format(t)}
			</text>
		{/each}

		{#each months as m, i (m.month)}
			{@const x = pad.left + slot * i + (slot - barW) / 2}
			<!-- Hit target is the whole column slot, larger than the bar. -->
			<g
				role="button"
				tabindex="0"
				aria-label={`${longLabel(m.month)}: ${formatNumber(m.netto)}, ${m.soCount} SO`}
				onpointerenter={() => (active = i)}
				onpointerleave={() => (active = null)}
				onfocus={() => (active = i)}
				onblur={() => (active = null)}
				class="outline-none"
			>
				<rect x={pad.left + slot * i} y={pad.top} width={slot} height={plotH} fill="transparent" />
				<path d={barPath(x, m.netto)} class="chart-bar" opacity={active === null || active === i ? 1 : 0.45} />
			</g>
			<text x={pad.left + slot * i + slot / 2} y={H - 8} text-anchor="middle" class="fill-muted-foreground text-[11px]">
				{label(m.month)}
			</text>
		{/each}
	</svg>

	{#if tip}
		<div
			class="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-md border bg-popover px-3 py-2 text-xs shadow-md"
			style={`left:${tipX}%`}
		>
			<div class="text-sm font-semibold tabular-nums">{formatNumber(tip.netto)}</div>
			<div class="text-muted-foreground">{longLabel(tip.month)} · {tip.soCount} SO</div>
		</div>
	{/if}

	<button type="button" class="mt-2 text-xs text-muted-foreground underline-offset-2 hover:underline" onclick={() => (showTable = !showTable)}>
		{showTable ? 'Sembunyikan tabel' : 'Lihat sebagai tabel'}
	</button>
	{#if showTable}
		<table class="mt-2 w-full text-sm">
			<thead>
				<tr class="border-b text-left text-muted-foreground">
					<th class="py-1.5 font-medium">Bulan</th>
					<th class="py-1.5 text-right font-medium">Jumlah SO</th>
					<th class="py-1.5 text-right font-medium">Nilai (Netto)</th>
				</tr>
			</thead>
			<tbody>
				{#each months as m (m.month)}
					<tr class="border-b last:border-0">
						<td class="py-1.5">{longLabel(m.month)}</td>
						<td class="py-1.5 text-right tabular-nums">{m.soCount}</td>
						<td class="py-1.5 text-right tabular-nums">{formatNumber(m.netto)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>

<style>
	/* Validated series blue (dataviz palette slot 1) for light and dark surfaces. */
	.chart-bar {
		fill: #2a78d6;
		transition: opacity 120ms;
	}
	:global(.dark) .chart-bar {
		fill: #3987e5;
	}
</style>
