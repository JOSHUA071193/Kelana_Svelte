import fs from 'fs';
let s = fs.readFileSync('.patch.mjs', 'utf8');
const marker = "\t['\tparamPrefix=\"out_\"\n', '\t{paramPrefix}\n'],";
if (!s.includes(marker)) throw new Error('marker');
const extra = marker + `
	["groupable: true }\n\t];\n\n\t// --- new / edit", "groupable: true }\n\t]);\n\n\t// --- new / edit"],
	[
		'\t\t\t<Button size="sm" variant="outline" class="h-8" onclick={() => actionRow && formPembayaranSupplier(actionRow)}>\n\t\t\t\t<FileText />\n\t\t\t\tForm Pembayaran Supplier\n\t\t\t</Button>',
		'\t\t\t{#if modul === \'KAS\'}\n\t\t\t\t<Button size="sm" variant="outline" class="h-8" onclick={() => actionRow && formPembayaranSupplier(actionRow)}>\n\t\t\t\t\t<FileText />\n\t\t\t\t\tForm Pembayaran Supplier\n\t\t\t\t</Button>\n\t\t\t{/if}'
	],
	[
		'\t\t\t\t\t<ContextMenu.Item onSelect={() => formPembayaranSupplier(item)}>\n\t\t\t\t\t\t<FileText />\n\t\t\t\t\t\tForm Pembayaran Supplier\n\t\t\t\t\t</ContextMenu.Item>',
		'\t\t\t\t\t{#if modul === \'KAS\'}\n\t\t\t\t\t\t<ContextMenu.Item onSelect={() => formPembayaranSupplier(item)}>\n\t\t\t\t\t\t\t<FileText />\n\t\t\t\t\t\t\tForm Pembayaran Supplier\n\t\t\t\t\t\t</ContextMenu.Item>\n\t\t\t\t\t{/if}'
	],`;
s = s.replace(marker, extra);
fs.writeFileSync('.patch.mjs', s);
console.log('ok');
