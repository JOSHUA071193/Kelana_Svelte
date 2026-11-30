<script lang="ts">
	/**
	 * The Export button of a detail grid (one that pages from its own endpoint, so the rows on
	 * screen are only one page): CSV or Excel of every row `build` returns. Writes files the same
	 * way DataTable's own export does, so a download from either behaves identically.
	 */
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import Download from '@lucide/svelte/icons/download';
	import FileSpreadsheet from '@lucide/svelte/icons/file-spreadsheet';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';

	let {
		fileName,
		sheetName,
		build
	}: {
		/** Without extension. */
		fileName: string;
		sheetName: string;
		/** Header row first, then one array per data row. */
		build: () => Promise<unknown[][]>;
	} = $props();

	let exporting = $state(false);

	function downloadBlob(blob: Blob, name: string) {
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = name;
		document.body.appendChild(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
	}

	async function run(kind: 'csv' | 'xlsx') {
		if (exporting) return;
		exporting = true;
		try {
			const table = await build();
			if (kind === 'csv') {
				const escape = (v: unknown) => {
					const s = String(v ?? '');
					return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
				};
				const csv = '﻿' + table.map((row) => row.map(escape).join(',')).join('\r\n');
				downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${fileName}.csv`);
			} else {
				const XLSX = await import('xlsx');
				const workbook = XLSX.utils.book_new();
				XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(table), sheetName);
				XLSX.writeFile(workbook, `${fileName}.xlsx`);
			}
		} catch {
			toast.error('Export gagal. Coba lagi.');
		} finally {
			exporting = false;
		}
	}
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				type="button"
				variant="outline"
				size="sm"
				class="h-8"
				disabled={exporting}
				title="Export data yang cocok pencarian saat ini"
			>
				{#if exporting}
					<LoaderCircle class="animate-spin" />
				{:else}
					<Download class="size-3.5" />
				{/if}
				<span class="hidden sm:inline">Export</span>
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="start">
		<DropdownMenu.Item onSelect={() => run('csv')}>
			<Download />
			CSV
		</DropdownMenu.Item>
		<DropdownMenu.Item onSelect={() => run('xlsx')}>
			<FileSpreadsheet />
			Excel (.xlsx)
		</DropdownMenu.Item>
	</DropdownMenu.Content>
</DropdownMenu.Root>
