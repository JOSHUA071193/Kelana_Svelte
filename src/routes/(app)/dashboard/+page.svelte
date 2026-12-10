<script lang="ts">
	import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '$lib/components/ui/card';
	import { formatDate, formatNumber } from '$lib/format';
	import MonthlySalesChart from '$lib/components/dashboard/monthly-sales-chart.svelte';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import Minus from '@lucide/svelte/icons/minus';

	let { data } = $props();
	const d = $derived(data.dashboard);

	const compact = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });
	const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
	const monthName = $derived(MONTHS[Number(d.today.slice(5, 7)) - 1]);
	const year = $derived(d.today.slice(0, 4));

	/** Change vs last month, as a signed percentage; null when last month was 0. */
	function delta(now: number, before: number): number | null {
		if (before === 0) return null;
		return ((now - before) / before) * 100;
	}
	const salesDelta = $derived(delta(d.salesThisMonth.netto, d.salesLastMonth.netto));
	const sjDelta = $derived(delta(d.sjThisMonth, d.sjLastMonth));
</script>

{#snippet deltaLine(pct: number | null, lastLabel: string)}
	{#if pct === null}
		<p class="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Minus class="size-3.5" />Bulan lalu: {lastLabel}</p>
	{:else}
		<p class={['mt-1 flex items-center gap-1 text-xs', pct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400']}>
			{#if pct >= 0}<TrendingUp class="size-3.5" />{:else}<TrendingDown class="size-3.5" />{/if}
			{pct >= 0 ? '+' : ''}{pct.toFixed(0)}% <span class="text-muted-foreground">vs bulan lalu ({lastLabel})</span>
		</p>
	{/if}
{/snippet}

<svelte:head>
	<title>Dashboard — Jaya Kelana ERP System</title>
</svelte:head>

<div class="flex flex-col gap-6">
	<div>
		<h1 class="text-xl font-bold tracking-tight sm:text-2xl">Dashboard</h1>
		<p class="mt-1 text-sm text-muted-foreground">
			{data.member?.name ?? 'Jaya Kelana ERP System'} · per {formatDate(d.today)}
		</p>
	</div>

	{#if data.memberId === 0}
		<div class="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
			Akun Anda belum terhubung ke Member mana pun, jadi semua angka kosong. Hubungi Administrator.
		</div>
	{/if}

	<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<Card>
			<CardContent class="py-5">
				<p class="text-sm text-muted-foreground">Penjualan {monthName}</p>
				<p class="mt-1 text-2xl font-semibold tabular-nums" title={formatNumber(d.salesThisMonth.netto)}>
					{compact.format(d.salesThisMonth.netto)}
				</p>
				<p class="text-xs text-muted-foreground">{d.salesThisMonth.soCount} SO</p>
				{@render deltaLine(salesDelta, compact.format(d.salesLastMonth.netto))}
			</CardContent>
		</Card>
		<Card>
			<CardContent class="py-5">
				<p class="text-sm text-muted-foreground">Penjualan {year}</p>
				<p class="mt-1 text-2xl font-semibold tabular-nums" title={formatNumber(d.salesYtd.netto)}>{compact.format(d.salesYtd.netto)}</p>
				<p class="text-xs text-muted-foreground">{d.salesYtd.soCount} SO sejak 1 Januari</p>
			</CardContent>
		</Card>
		<Card>
			<CardContent class="py-5">
				<p class="text-sm text-muted-foreground">Surat Jalan {monthName}</p>
				<p class="mt-1 text-2xl font-semibold tabular-nums">{formatNumber(d.sjThisMonth)}</p>
				<p class="text-xs text-muted-foreground">di luar SJ batal &amp; retur</p>
				{@render deltaLine(sjDelta, formatNumber(d.sjLastMonth))}
			</CardContent>
		</Card>
		<Card>
			<CardContent class="py-5">
				<p class="text-sm text-muted-foreground">PO berjalan</p>
				<p class="mt-1 text-2xl font-semibold tabular-nums">{formatNumber(d.poOpen.count)}</p>
				<p class="text-xs text-muted-foreground">
					sudah diproses, belum di-closing{d.poOpen.oldest ? ` · tertua ${formatDate(d.poOpen.oldest)}` : ''}
				</p>
			</CardContent>
		</Card>
	</div>

	<div class="grid grid-cols-3 gap-4 rounded-md border px-4 py-3 text-sm">
		<div><span class="text-muted-foreground">Customer aktif</span> <span class="ml-1 font-semibold tabular-nums">{formatNumber(d.counts.customerAktif)}</span></div>
		<div><span class="text-muted-foreground">Barang aktif</span> <span class="ml-1 font-semibold tabular-nums">{formatNumber(d.counts.barangAktif)}</span></div>
		<div><span class="text-muted-foreground">Supplier</span> <span class="ml-1 font-semibold tabular-nums">{formatNumber(d.counts.supplier)}</span></div>
	</div>

	<Card>
		<CardHeader>
			<CardTitle>Penjualan per bulan</CardTitle>
			<CardDescription>Nilai netto Sales Order, 12 bulan terakhir</CardDescription>
		</CardHeader>
		<CardContent>
			<MonthlySalesChart months={d.monthly} />
		</CardContent>
	</Card>

	<div class="grid grid-cols-1 gap-4 lg:grid-cols-5">
		<Card class="lg:col-span-3">
			<CardHeader>
				<CardTitle>Sales Order terbaru</CardTitle>
			</CardHeader>
			<CardContent class="p-0">
				<div class="overflow-x-auto">
					<table class="w-full text-sm">
						<thead>
							<tr class="border-b text-left text-muted-foreground">
								<th class="px-4 py-2.5 font-medium">No. SO</th>
								<th class="px-4 py-2.5 font-medium">Tanggal</th>
								<th class="px-4 py-2.5 font-medium">Customer</th>
								<th class="px-4 py-2.5 font-medium">Salesman</th>
								<th class="px-4 py-2.5 text-right font-medium">Netto</th>
							</tr>
						</thead>
						<tbody>
							{#each d.recentSo as so (so.id)}
								<tr class="border-b last:border-0 hover:bg-muted/50">
									<td class="px-4 py-2.5 font-medium whitespace-nowrap">{so.orderId}</td>
									<td class="px-4 py-2.5 whitespace-nowrap">{formatDate(so.tgl)}</td>
									<td class="max-w-[220px] truncate px-4 py-2.5" title={so.customer}>{so.customer}</td>
									<td class="px-4 py-2.5 whitespace-nowrap">{so.salesman || '-'}</td>
									<td class="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">{formatNumber(so.netto)}</td>
								</tr>
							{:else}
								<tr><td colspan="5" class="px-4 py-6 text-center text-muted-foreground">Belum ada Sales Order.</td></tr>
							{/each}
						</tbody>
					</table>
				</div>
			</CardContent>
		</Card>

		<Card class="lg:col-span-2">
			<CardHeader>
				<CardTitle>Top 5 customer</CardTitle>
				<CardDescription>Nilai netto SO, 12 bulan terakhir</CardDescription>
			</CardHeader>
			<CardContent>
				<ol class="grid gap-3">
					{#each d.topCustomers as c, i (c.customerId)}
						{@const share = d.topCustomers[0].netto > 0 ? (c.netto / d.topCustomers[0].netto) * 100 : 0}
						<li class="grid gap-1">
							<div class="flex items-baseline justify-between gap-3 text-sm">
								<span class="truncate" title={c.customer}><span class="mr-1 text-muted-foreground">{i + 1}.</span>{c.customer}</span>
								<span class="shrink-0 font-medium tabular-nums" title={formatNumber(c.netto)}>{compact.format(c.netto)}</span>
							</div>
							<!-- Meter relative to #1; the track is a lighter step of the same hue. -->
							<div class="h-1.5 rounded-full bg-[#2a78d6]/15 dark:bg-[#3987e5]/20">
								<div class="h-full rounded-full bg-[#2a78d6] dark:bg-[#3987e5]" style={`width:${share}%`}></div>
							</div>
							<span class="text-xs text-muted-foreground">{c.soCount} SO</span>
						</li>
					{:else}
						<li class="text-sm text-muted-foreground">Belum ada penjualan.</li>
					{/each}
				</ol>
			</CardContent>
		</Card>
	</div>
</div>
