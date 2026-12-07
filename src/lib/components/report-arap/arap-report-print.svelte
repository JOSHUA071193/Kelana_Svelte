<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';
	import { ARAP_SIDE, type ArapDataset, type ArapPilihan, type ArapReport, type ArapRow, type ArapSide } from '$lib/types/report-arap';

	/**
	 * The old ReportViewer reports, one layout per .mrt (rpt_ar_* / rpt_ap_*, the same but for the
	 * labels): rpt_*_listing1, rpt_*_pembayaran1, rpt_*_ledger, rpt_*_mutasi, rpt_*_detail_ar / ap and
	 * rpt_*_detail_aging. Each keeps the report's page size, column positions (inches of its band),
	 * alignment and number formats: rows in the Indonesian format ("1.234,56", the listing without
	 * decimals), totals in "1,234.56". Header band: Tile1 (the member) left, Page N of M right, Tile3
	 * and Tile2 centred, the blue column header; then GroupHeaderBand1, the rows ({Line} numbered per
	 * group, Even rows tinted, negatives red), GroupFooterBand1 "Total =" and the summary "TOTAL =".
	 */
	let {
		data
	}: {
		data: { side: ArapSide; report: ArapReport; dataset: ArapDataset; pilihan: ArapPilihan; memberName: string; rows: ArapRow[]; saldoAwal: number };
	} = $props();

	type Fmt = 'id0' | 'id2' | 'en2' | 'date' | 'text';
	/** A band column: `key` is the row field ('#' = {Line}); x / w in the report's inches. */
	type Col = { key: string; label: string; x: number; w: number; align?: 'left' | 'center' | 'right'; head?: 'left' | 'center' | 'right'; fmt?: Fmt; sum?: boolean };
	type Spec = {
		/** Page width × height, inches (margins 0.39 all round). */
		page: [number, number];
		band: number;
		title: string;
		cols: Col[];
		/** GroupHeaderBand1. */
		group?: 'tipe' | 'tgl' | 'party-line' | 'party-box';
		/** "Total =" / "TOTAL =": the column it sits in and its alignment there. */
		label: { key: string; align: 'left' | 'center' | 'right'; sub: string; total: string };
		/** GroupFooterBand1's border: the bottom only, or a box. */
		subBorder?: 'bottom' | 'box';
		/** The Even / Odd row styles (rpt_*_mutasi has none, and black header text). */
		striped: boolean;
	};

	const meta = $derived(ARAP_SIDE[data.side]);
	const ar = $derived(data.side === 'ar');

	const spec = $derived.by((): Spec => {
		const party = meta.party;
		const doc = meta.doc.toUpperCase();
		switch (data.dataset) {
			case 'transaksi':
				return {
					page: [16, 11.69],
					band: 15.22,
					title: ar ? 'LISTING TRANSAKSI PENJUALAN' : 'LISTING BUKU PEMBELIAN',
					group: 'tipe',
					striped: true,
					subBorder: 'bottom',
					label: { key: 'accountName', align: 'center', sub: 'Total =', total: 'TOTAL =' },
					cols: [
						{ key: '#', label: 'No.', x: 0, w: 0.4, align: 'center', head: 'right' },
						{ key: 'noBukti', label: 'Bukti#.', x: 0.4, w: 1.6 },
						{ key: 'tanggal', label: 'Tanggal', x: 2, w: 1.4, align: 'center', head: 'center', fmt: 'date' },
						{ key: 'accountName', label: party, x: 3.4, w: 4.1 },
						{ key: 'dpp', label: 'DPP', x: 7.5, w: 1.4, align: 'right', head: 'center', fmt: 'id0', sum: true },
						{ key: 'ppn', label: 'PPN', x: 8.9, w: 1.2, align: 'right', head: 'center', fmt: 'id0', sum: true },
						{ key: 'tagihan', label: 'Tagihan', x: 10.1, w: 1.4, align: 'right', head: 'center', fmt: 'id0', sum: true },
						{ key: 'keterangan', label: 'Keterangan', x: 11.5, w: 3.7 }
					]
				};
			case 'pembayaran':
				return {
					page: [12, 11.69],
					band: 11.22,
					title: ar ? 'LISTING PENERIMAAN PEMBAYARAN PIUTANG' : 'LISTING PEMBAYARAN HUTANG',
					group: 'tgl',
					striped: true,
					subBorder: 'bottom',
					label: { key: 'accountName', align: 'center', sub: 'Total =', total: 'TOTAL =' },
					cols: [
						{ key: '#', label: 'No.', x: 0, w: 0.4, align: 'center', head: 'right' },
						{ key: 'noVoucher', label: 'No Voucher', x: 0.4, w: 1.6 },
						{ key: 'melalui', label: ar ? 'Penerimaan Melalui' : 'Pembayaran', x: 2, w: 2.8 },
						{ key: 'noFaktur', label: 'No Faktur', x: 4.8, w: 1.6 },
						{ key: 'accountName', label: `Nama ${party}`, x: 6.4, w: 2.4 },
						{ key: 'nilaiTagihan', label: 'Tagihan', x: 8.8, w: 1.1, align: 'right', head: 'center', fmt: 'id2', sum: true },
						{ key: 'nilaiPembayaran', label: 'Pembayaran', x: 9.9, w: 1.3, align: 'right', head: 'center', fmt: 'id2', sum: true }
					]
				};
			case 'kartu':
				return {
					page: [15, 11.69],
					band: 14.22,
					title: `KARTU ${doc}`,
					striped: true,
					label: { key: 'saldoAwal', align: 'left', sub: '', total: 'TOTAL =' },
					cols: [
						{ key: '#', label: 'No.', x: 0, w: 0.4, align: 'center', head: 'right' },
						{ key: 'noVoucher', label: 'No Voucher', x: 0.4, w: 1.6 },
						{ key: 'tgl', label: 'Tanggal', x: 2, w: 1, align: 'center', head: 'center', fmt: 'date' },
						{ key: 'saldoAwal', label: 'Saldo Awal', x: 3, w: 1.5, align: 'right', head: 'center', fmt: 'id2' },
						{ key: 'debet', label: 'Debet', x: 4.5, w: 1.5, align: 'right', head: 'center', fmt: 'id2', sum: true },
						{ key: 'kredit', label: 'Kredit', x: 6, w: 1.4, align: 'right', head: 'center', fmt: 'id2', sum: true },
						{ key: 'saldoAkhir', label: 'Saldo Akhir', x: 7.4, w: 1.4, align: 'right', head: 'center', fmt: 'id2' },
						{ key: 'keterangan', label: 'Keterangan', x: 8.8, w: 5.4 }
					]
				};
			case 'mutasi':
				return {
					page: [14, 8.5],
					band: 13.22,
					title: `MUTASI ${doc}`,
					striped: false,
					label: { key: 'kota', align: 'left', sub: '', total: 'TOTAL =' },
					cols: [
						{ key: 'accountNo', label: 'Account', x: 0, w: 0.8 },
						{ key: 'accountName', label: 'Nama', x: 0.8, w: 2.8 },
						{ key: 'alamat', label: 'Alamat', x: 3.6, w: 2.4 },
						{ key: 'kota', label: 'Kota', x: 6, w: 1.7 },
						{ key: 'saldoAwal', label: 'Saldo Awal', x: 7.7, w: 1.4, align: 'right', head: 'right', fmt: 'en2', sum: true },
						{ key: 'mutasiDebet', label: 'Mutasi Debet', x: 9.1, w: 1.5, align: 'right', head: 'right', fmt: 'en2', sum: true },
						{ key: 'mutasiKredit', label: 'Mutasi Kredit', x: 10.6, w: 1.3, align: 'right', head: 'right', fmt: 'en2', sum: true },
						{ key: 'saldoAkhir', label: 'Saldo Akhir', x: 11.9, w: 1.3, align: 'right', head: 'right', fmt: 'en2', sum: true }
					]
				};
			case 'detail':
				return {
					page: [10, 11.69],
					band: 9.22,
					title: `DETAIL SISA ${doc}`,
					group: 'party-line',
					striped: true,
					subBorder: 'box',
					label: { key: 'tipeDokumen', align: 'right', sub: 'Total  =', total: 'TOTAL  =' },
					cols: [
						{ key: '#', label: 'No.', x: 0, w: 0.4, align: 'center', head: 'right' },
						{ key: 'noBukti', label: 'No Bukti', x: 0.4, w: 1.7 },
						{ key: 'tanggal', label: 'Tanggal', x: 2.1, w: 1.3, align: 'center', head: 'center', fmt: 'date' },
						{ key: 'tipeDokumen', label: 'Tipe Dokumen', x: 3.4, w: 4 },
						{ key: 'saldo', label: 'Saldo Akhir', x: 7.4, w: 1.8, align: 'right', head: 'center', fmt: 'en2', sum: true }
					]
				};
			case 'aging':
				return {
					page: [15, 11.69],
					band: 14.22,
					title: `AGING DETAIL ${doc}`,
					group: 'party-box',
					striped: true,
					subBorder: 'box',
					label: { key: 'tipeDokumen', align: 'left', sub: 'TOTAL =', total: 'TOTAL =' },
					cols: [
						{ key: '#', label: 'No.', x: 0, w: 1, align: 'center', head: 'center' },
						{ key: 'noBukti', label: 'No Bukti', x: 1, w: 1.6 },
						{ key: 'tanggal', label: 'Tanggal', x: 2.6, w: 1.3, align: 'center', head: 'center', fmt: 'date' },
						{ key: 'tipeDokumen', label: 'Tipe Dokumen', x: 3.9, w: 1.8 },
						{ key: 'saldo', label: 'Saldo Akhir', x: 5.7, w: 1.5, align: 'right', head: 'center', fmt: 'en2', sum: true },
						{ key: 'bjt', label: 'BJT', x: 7.2, w: 1.4, align: 'right', head: 'center', fmt: 'id2', sum: true },
						{ key: 'jt15', label: 'Saldo 1-15', x: 8.6, w: 1.5, align: 'right', head: 'center', fmt: 'id2', sum: true },
						{ key: 'jt30', label: 'Saldo 16-30', x: 10.1, w: 1.4, align: 'right', head: 'center', fmt: 'id2', sum: true },
						{ key: 'jt60', label: 'Saldo 31-60', x: 11.5, w: 1.4, align: 'right', head: 'center', fmt: 'id2', sum: true },
						{ key: 'jt61', label: 'Saldo >60', x: 12.9, w: 1.3, align: 'right', head: 'center', fmt: 'id2', sum: true }
					]
				};
		}
	});

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};
	/** The procedures' Tile2. */
	const periode = $derived(
		data.report === 'listing' || data.report === 'kartu'
			? `PERIODE : ${tgl(data.pilihan.tglStart)} S/D ${tgl(data.pilihan.tglEnd)}`.toUpperCase()
			: `PERIODE : ${MONTHS[Number(data.pilihan.periode.slice(5, 7)) - 1]}-${data.pilihan.periode.slice(0, 4)}`.toUpperCase()
	);

	const fmtNum = (v: number, f: Fmt) => {
		if (f === 'id0') return v.toLocaleString('id-ID', { maximumFractionDigits: 0 });
		if (f === 'id2') return v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
		return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	};
	const cell = (r: ArapRow, c: Col, line: number) => {
		if (c.key === '#') return String(line);
		const v = r[c.key];
		if (c.fmt === 'date') return tgl(String(v ?? ''));
		if (c.fmt && c.fmt !== 'text') return fmtNum(Number(v ?? 0), c.fmt);
		return String(v ?? '');
	};
	const neg = (r: ArapRow, c: Col) => spec.striped && !!c.fmt && c.fmt !== 'date' && Number(r[c.key] ?? 0) < 0;

	const groupKey = (r: ArapRow) => {
		switch (spec.group) {
			case 'tipe':
				return String(r.tipeDokumen ?? '');
			case 'tgl':
				return String(r.tgl ?? '');
			case 'party-line':
			case 'party-box':
				return String(r.accountNo ?? '');
			default:
				return '';
		}
	};
	const groups = $derived.by(() => {
		if (!spec.group) return [{ key: '', rows: data.rows }];
		const out: { key: string; rows: ArapRow[] }[] = [];
		for (const r of data.rows) {
			const k = groupKey(r);
			const last = out.at(-1);
			if (last && last.key === k) last.rows.push(r);
			else out.push({ key: k, rows: [r] });
		}
		return out;
	});
	const sumOf = (rows: ArapRow[], key: string) => rows.reduce((t, r) => t + Number(r[key] ?? 0), 0);
	const pct = (inch: number) => `${(inch / spec.cols.reduce((t, c) => Math.max(t, c.x + c.w), 0)) * 100}%`;
	const span = $derived(spec.cols.length);

	const pageCss = $derived(
		`<style>@page{size:${spec.page[0]}in ${spec.page[1]}in;margin:0.39in 0.39in 0.39in 0.39in;` +
			`@top-right{content:"Page " counter(page) " of " counter(pages);font:10pt Arial,sans-serif}}</style>`
	);

	onMount(autoPrint);
</script>

<svelte:head>
	<title>{spec.title} {periode}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pageCss}
</svelte:head>

{#snippet totalRow(rows: ArapRow[], text: string, cls: string)}
	<tr class={cls}>
		{#each spec.cols as c (c.key)}
			{#if c.key === spec.label.key}
				<td class={['b', `t-${spec.label.align}`]}>{text}</td>
			{:else if c.sum}
				<td class="b t-right nw">{fmtNum(sumOf(rows, c.key), 'en2')}</td>
			{:else}
				<td></td>
			{/if}
		{/each}
	</tr>
{/snippet}

<div class="toolbar">
	<span>{spec.title} · {periode}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet" style:width={`${spec.page[0]}in`} style:min-height={`${spec.page[1]}in`}>
	<table class="rpt">
		<colgroup>
			{#each spec.cols as c (c.key)}<col style:width={pct(c.w)} />{/each}
		</colgroup>
		<thead>
			<tr>
				<td colspan={span} class="intro">
					<div class="tile1">{data.memberName}</div>
					<div class="tile">{spec.title}</div>
					<div class="tile">{periode}</div>
					{#if data.dataset === 'kartu'}
						<table class="info">
							<tbody>
								<tr><td>Kode</td><td class="b">{data.pilihan.partyId}</td></tr>
								<tr><td>Nama</td><td class="b">{data.pilihan.partyName}</td></tr>
								<!-- Tile6 has no TextFormat in the report: the plain decimal(18,2). -->
								<tr><td>Saldo awal</td><td class="b">{data.saldoAwal.toFixed(2)}</td></tr>
							</tbody>
						</table>
					{/if}
				</td>
			</tr>
			<tr class={['cols', !spec.striped && 'plain']}>
				{#each spec.cols as c (c.key)}<th class={`t-${c.head ?? 'left'}`}>{c.label}</th>{/each}
			</tr>
		</thead>
		{#each groups as g (g.key)}
			<tbody>
				{#if spec.group === 'tipe'}
					<tr class="ghead"><td colspan={span} class="b">{g.key}</td></tr>
				{:else if spec.group === 'tgl'}
					<tr class="ghead"><td colspan="2" class="b t-center">{tgl(g.key)}</td><td colspan={span - 2}></td></tr>
				{:else if spec.group === 'party-line'}
					<tr class="ghead line-b"><td colspan="2" class="b">{g.key}</td><td colspan={span - 2} class="b">{g.rows[0].accountName}</td></tr>
				{:else if spec.group === 'party-box'}
					<tr class="ghead box"><td colspan={span} class="b">{g.key}<br />{g.rows[0].accountName}</td></tr>
				{/if}
				{#each g.rows as r, i (r.id)}
					<tr class={['row', spec.striped && (i % 2 === 1 ? 'even' : 'odd')]}>
						{#each spec.cols as c (c.key)}
							<td class={[`t-${c.align ?? 'left'}`, c.fmt && c.fmt !== 'text' && 'nw', neg(r, c) && 'neg']}>{cell(r, c, i + 1)}</td>
						{/each}
					</tr>
				{/each}
				{#if spec.group}{@render totalRow(g.rows, spec.label.sub, spec.subBorder === 'box' ? 'sub box' : 'sub')}{/if}
			</tbody>
		{:else}
			<tbody><tr class="row"><td colspan={span} class="t-center muted">Tidak ada data.</td></tr></tbody>
		{/each}
		<tbody>{@render totalRow(data.rows, spec.label.total, 'grand box')}</tbody>
	</table>
</main>

<style>
	:global(html),
	:global(body) {
		background: #f3f4f6 !important;
		color: #000 !important;
	}
	.toolbar {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		max-width: 16in;
		margin: 1rem auto 0;
		font: 14px system-ui, sans-serif;
	}
	.toolbar span {
		flex: 1;
		color: #555;
	}
	.toolbar button {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.4rem 0.9rem;
		border: 1px solid #ccc;
		border-radius: 6px;
		background: #fff;
		cursor: pointer;
	}
	.sheet {
		box-sizing: border-box;
		margin: 0.75rem auto 2rem;
		padding: 0.39in;
		background: #fff;
		font: 10pt Arial, Helvetica, sans-serif;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
	}
	table.rpt {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	.intro {
		padding: 0 0 0.1in;
		border-bottom: 1px solid #000;
	}
	.tile1 {
		font-weight: bold;
		line-height: 0.2in;
	}
	.tile {
		font-weight: bold;
		text-align: center;
		line-height: 0.2in;
	}
	.info {
		margin-top: 0.1in;
		border-collapse: collapse;
	}
	.info td {
		padding: 0;
		line-height: 0.2in;
	}
	.info td:first-child {
		width: 2in;
	}
	.b {
		font-weight: bold;
	}
	.t-left {
		text-align: left;
	}
	.t-center {
		text-align: center;
	}
	.t-right {
		text-align: right;
	}
	.nw {
		white-space: nowrap;
	}
	.cols th {
		background: rgb(79 129 189);
		color: #fff;
		font-weight: bold;
		height: 0.3in;
		padding: 0 2px;
		border-left: 1px solid #fff;
		vertical-align: middle;
	}
	.cols th:first-child {
		border-left: 0;
	}
	.cols.plain th {
		color: #000;
		border-left: 0;
	}
	.ghead td {
		height: 0.3in;
		padding: 0 2px;
		vertical-align: middle;
	}
	.ghead.line-b td {
		border-bottom: 1px solid #000;
	}
	.ghead.box td {
		border: 1px solid #000;
		line-height: 0.2in;
	}
	.row td {
		height: 0.25in;
		padding: 0 2px;
		font-size: 9pt;
		vertical-align: middle;
		overflow-wrap: anywhere;
	}
	/* Odd: a left, right and bottom edge; Even: tinted with a right edge ([30:79:129:189]). */
	.row.odd td {
		border-bottom: 1px solid rgb(79 129 189 / 0.12);
	}
	.row.odd td:first-child {
		border-left: 1px solid rgb(79 129 189 / 0.12);
	}
	.row.odd td:last-child,
	.row.even td:last-child {
		border-right: 1px solid rgb(79 129 189 / 0.12);
	}
	.row.even td {
		background: rgb(79 129 189 / 0.12);
	}
	.neg {
		color: red;
	}
	.muted {
		color: #777;
	}
	.sub td,
	.grand td {
		height: 0.3in;
		padding: 0 2px;
		vertical-align: middle;
	}
	.sub td {
		border-bottom: 1px solid #000;
	}
	.box td {
		border-top: 1px solid #000;
		border-bottom: 1px solid #000;
	}
	.box td:first-child {
		border-left: 1px solid #000;
	}
	.box td:last-child {
		border-right: 1px solid #000;
	}
	.grand td {
		height: 0.4in;
	}
	tr {
		break-inside: avoid;
	}
	.ghead {
		break-after: avoid;
	}
	@media print {
		:global(html),
		:global(body) {
			background: #fff !important;
		}
		.toolbar {
			display: none;
		}
		.sheet {
			width: auto !important;
			min-height: 0 !important;
			margin: 0;
			padding: 0;
			box-shadow: none;
		}
		.row td,
		.cols th {
			print-color-adjust: exact;
			-webkit-print-color-adjust: exact;
		}
	}
</style>
