<script lang="ts">
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import { formatCurrency, formatDate } from '$lib/format';
	import Package from '@lucide/svelte/icons/package';
	import Users2 from '@lucide/svelte/icons/users-2';
	import Building2 from '@lucide/svelte/icons/building-2';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import FileText from '@lucide/svelte/icons/file-text';
	import ShoppingBag from '@lucide/svelte/icons/shopping-bag';
	import Wallet from '@lucide/svelte/icons/wallet';

	let { data } = $props();

	const statusVariant: Record<string, 'default' | 'secondary' | 'success' | 'warning' | 'destructive'> = {
		Draft: 'secondary',
		Confirmed: 'default',
		Diproses: 'warning',
		Selesai: 'success',
		Batal: 'destructive'
	};

	let statCards = $derived([
		{ label: 'Total Produk', value: data.stats.totalProducts.toLocaleString('id-ID'), icon: Package, hint: 'Aktif & non-aktif' },
		{ label: 'Customer Aktif', value: data.stats.totalCustomers.toLocaleString('id-ID'), icon: Users2, hint: 'Total customer aktif' },
		{ label: 'Supplier Aktif', value: data.stats.totalSuppliers.toLocaleString('id-ID'), icon: Building2, hint: 'Total supplier aktif' },
		{ label: 'Stok Menipis', value: data.stats.lowStockCount.toLocaleString('id-ID'), icon: TriangleAlert, hint: 'Produk di bawah minimum stok', warn: true },
		{ label: 'SO Berjalan', value: data.stats.openSalesOrders.toLocaleString('id-ID'), icon: FileText, hint: 'Confirmed + Diproses' },
		{ label: 'PO Berjalan', value: data.stats.openPurchaseOrders.toLocaleString('id-ID'), icon: ShoppingBag, hint: 'Confirmed + Diterima Sebagian' }
	]);
</script>

<svelte:head>
	<title>Dashboard — KELANA ERP System</title>
</svelte:head>

<div class="flex flex-col gap-6">
	<div>
		<h1 class="text-xl font-bold tracking-tight sm:text-2xl">Dashboard</h1>
		<p class="text-sm text-muted-foreground mt-1">Ringkasan operasional KELANA ERP System.</p>
	</div>

	<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
		<Card class="lg:col-span-1 sm:col-span-2">
			<CardContent class="flex items-center justify-between py-5">
				<div>
					<p class="text-sm text-muted-foreground">Total Nilai Penjualan</p>
					<p class="text-2xl font-bold mt-1">{formatCurrency(data.stats.totalSalesValue)}</p>
					<p class="text-xs text-muted-foreground mt-1">Akumulasi seluruh Sales Order (di luar status Batal)</p>
				</div>
				<div class="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
					<Wallet class="size-6" />
				</div>
			</CardContent>
		</Card>

		{#each statCards as stat (stat.label)}
			<Card>
				<CardContent class="flex items-center justify-between py-5">
					<div>
						<p class="text-sm text-muted-foreground">{stat.label}</p>
						<p class="text-2xl font-bold mt-1">{stat.value}</p>
						<p class="text-xs text-muted-foreground mt-1">{stat.hint}</p>
					</div>
					<div class={`flex size-12 items-center justify-center rounded-full ${stat.warn ? 'bg-warning/15 text-warning' : 'bg-primary/10 text-primary'}`}>
						<stat.icon class="size-6" />
					</div>
				</CardContent>
			</Card>
		{/each}
	</div>

	<Card>
		<CardHeader>
			<CardTitle>Sales Order Terbaru</CardTitle>
		</CardHeader>
		<CardContent class="p-0">
			<div class="overflow-x-auto">
				<table class="w-full text-sm">
					<thead>
						<tr class="border-b text-left text-muted-foreground">
							<th class="px-4 py-2.5 font-medium">No. SO</th>
							<th class="px-4 py-2.5 font-medium">Customer</th>
							<th class="px-4 py-2.5 font-medium">Tanggal</th>
							<th class="px-4 py-2.5 font-medium text-right">Total</th>
							<th class="px-4 py-2.5 font-medium">Status</th>
						</tr>
					</thead>
					<tbody>
						{#each data.recentSalesOrders as so (so.id)}
							<tr class="border-b last:border-0 hover:bg-muted/50">
								<td class="px-4 py-2.5 font-medium whitespace-nowrap">{so.soNumber}</td>
								<td class="px-4 py-2.5 whitespace-nowrap max-w-[200px] truncate">{so.customerName}</td>
								<td class="px-4 py-2.5 whitespace-nowrap">{formatDate(so.soDate)}</td>
								<td class="px-4 py-2.5 text-right whitespace-nowrap">{formatCurrency(so.total)}</td>
								<td class="px-4 py-2.5">
									<Badge variant={statusVariant[so.status] ?? 'secondary'}>{so.status}</Badge>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</CardContent>
	</Card>
</div>
