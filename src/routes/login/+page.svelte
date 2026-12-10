<script lang="ts">
	import { enhance } from '$app/forms';
	import { focusField } from '$lib/form-errors';
	import { page } from '$app/state';
	import { enterToNext } from '$lib/actions/enter-to-next';
	import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Button } from '$lib/components/ui/button';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import InstallAppButton from '$lib/components/layout/install-app-button.svelte';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import type { ActionData } from './$types';

	const startYear = 2020;
	const currentYear = new Date().getFullYear();
	const copyrightText = startYear === currentYear ? `${startYear}` : `${startYear}–${currentYear}`;


	let { form }: { form: ActionData } = $props();
	let loading = $state(false);
	let remember = $state(false);
	let showPassword = $state(false);

	const NOTICES: Record<string, string> = {
		'password-changed': 'Password berhasil diubah. Silakan login kembali.',
		// The generic fallback for a session that just died with no explanation attached —
		// `hooks.server.ts` only ever sees a cookie that no longer resolves, never why (another
		// device logging in, a password change, deactivation), so it can't be more specific
		// than this. When the kick arrives live instead (chat-client.svelte.ts's SSE push), the
		// exact device is known at that moment and rides along as `device`/`ip`, which takes
		// priority over this generic text below.
		'session-ended': 'Sesi Anda telah berakhir — mungkin karena login di perangkat lain. Silakan login kembali.'
	};
	let notice = $derived.by(() => {
		const params = page.url.searchParams;
		if (params.get('notice') !== 'session-ended') return NOTICES[params.get('notice') ?? ''] ?? null;

		const device = params.get('device');
		if (!device) return NOTICES['session-ended'];
		const ip = params.get('ip');
		return `Sesi Anda diakhiri karena ada login baru dari ${device}${ip ? ` (IP: ${ip})` : ''}. Kalau itu bukan Anda, segera ganti password setelah login.`;
	});
</script>

<svelte:head>
	<title>Login — Jaya Kelana ERP System</title>
</svelte:head>

<div class="min-h-svh w-full relative overflow-hidden flex items-center justify-center p-4 lg:justify-end lg:pr-[8vw]">
	<!--
		Login background: the COT home picture (PowerONE Distribution / PT. Jaya Kelana Abadi
		Indonesia), static/images/login-bg.jpg. Its brand text sits on the left, so on wide
		screens the card moves right and the shade stays light.
	-->
	<img src="/images/login-bg.jpg" alt="" class="absolute inset-0 h-full w-full object-cover object-left" />
	<div class="absolute inset-0 bg-black/40 lg:bg-black/10"></div>

	<Card class="relative z-10 w-full max-w-md shadow-xl">
		<CardHeader>
			<div class="mb-2 flex flex-col items-center gap-0 text-primary">
				<img src="/images/logo.png" alt="" class="size-[120px] object-contain" />
				<span class="-mt-1 text-lg font-bold">Jaya Kelana ERP System</span>
			</div>
			<CardTitle class="text-xl">Masuk ke akun Anda</CardTitle>
			<CardDescription>Gunakan username dan password yang terdaftar.</CardDescription>
		</CardHeader>
		<CardContent>
			<form
				method="POST"
				use:enterToNext
				use:enhance={({ formElement }) => {
					loading = true;
					return async ({ result, update }) => {
						await update();
						loading = false;
						// The message shows inline above; the cursor goes where the retry starts.
						if (result.type === 'failure') focusField(formElement, result.data?.field);
					};
				}}
				class="grid gap-4"
			>
				{#if form?.error}
					<div class="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
						{form.error}
					</div>
				{:else if notice}
					<div class="rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-primary">
						{notice}
					</div>
				{/if}
				<div class="grid gap-1.5">
					<Label for="username">Username</Label>
					<Input
						id="username"
						name="username"
						autocomplete="username"
						value={form?.username ?? ''}
						required
					/>
				</div>
				<div class="grid gap-1.5">
					<Label for="password">Password</Label>
					<div class="relative">
						<Input
							id="password"
							name="password"
							type={showPassword ? 'text' : 'password'}
							autocomplete="current-password"
							data-enter-submit
							class="pr-10"
							required
						/>
						<button
							type="button"
							tabindex={-1}
							onclick={() => (showPassword = !showPassword)}
							title={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
							class="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md hover:bg-muted"
						>
							{#if showPassword}
								<EyeOff class="size-4 text-muted-foreground" />
							{:else}
								<Eye class="size-4 text-muted-foreground" />
							{/if}
						</button>
					</div>
				</div>
				<div class="flex items-center gap-2">
					<Checkbox id="remember" bind:checked={remember} />
					<Label for="remember" class="cursor-pointer text-sm font-normal text-muted-foreground">
						Ingat saya di perangkat ini
					</Label>
				</div>
				<input type="hidden" name="remember" value={remember ? 'true' : 'false'} />
				<Button type="submit" class="mt-2 w-full" disabled={loading}>
					{#if loading}
						<LoaderCircle class="animate-spin" />
					{/if}
					Sign In
				</Button>
			</form>
			<!-- Right under Sign In but outside the form, so Enter in the fields still signs in.
			     Renders nothing (no gap either) when the app can't be installed. -->
			<InstallAppButton variant="text" />
		</CardContent>
		<CardFooter class="justify-center pt-0">
			<p class="text-center text-xs text-muted-foreground">
				&copy; {copyrightText} PT. PowerGEN Infotech System
			</p>
		</CardFooter>
	</Card>
</div>
