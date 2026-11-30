import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

// Avoids depending on @types/node just for this one env read.
declare const process: { env: Record<string, string | undefined> };

export default defineConfig({
	server: {
		// 5180 rather than Vite's default 5173, which is taken by another app on the dev
		// machine — landing on it meant the browser hit that app instead and every route
		// here answered 404. PORT still overrides for the dev tooling.
		port: process.env.PORT ? Number(process.env.PORT) : 5180,
		strictPort: false
	},
	optimizeDeps: {
		// `@lucide/svelte` is imported one icon at a time (`.../icons/plus`, etc.).
		// Without this, Vite's dev optimizer discovers them in batches as you
		// navigate, and each new batch triggers "optimized dependencies changed →
		// full reload" — which kills any in-flight form POST (spinner hangs).
		// Pre-bundling the whole icon set once removes the thrash.
		// `xlsx` likewise: only ever loaded with `await import('xlsx')` on a click (export, import,
		// Download Template), so the optimizer first meets it then — and its "dependencies
		// changed → reload" wipes the open dialog before the file is written.
		// The glob misses lucide's alias files (`more-horizontal` → ellipsis, `users-2`, `smile-plus`),
		// so those used here are listed by name. The rest are what the startup scan missed and found
		// mid-session instead, each costing a reload (dev log, 2026-10-21) — `jspdf` is loaded on
		// click like `xlsx`.
		include: [
			'@lucide/svelte/icons/*',
			'@lucide/svelte/icons/more-horizontal',
			'@lucide/svelte/icons/smile-plus',
			'@lucide/svelte/icons/users-2',
			'bits-ui',
			'svelte-sonner',
			'tailwind-merge',
			'tailwind-variants',
			'xlsx',
			'jspdf',
			'jspdf-autotable'
		]
	},
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) => filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// Self-hosted Node build — this is what runs behind IIS (as a reverse-proxied Node
			// process) on the deployment server. See DEPLOY.md for the full IIS setup.
			adapter: adapter()
		})
	]
});
