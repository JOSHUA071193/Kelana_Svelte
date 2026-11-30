/**
 * Entry point for IIS (HttpPlatformHandler) — see DEPLOY.md, step 2.
 *
 * IIS picks a free port per process and expects the app to listen on it. The documented way to
 * hand that over is `<environmentVariable name="PORT" value="%HTTP_PLATFORM_PORT%" />`, but on
 * PNU-SERVER that substitution never reached Node: the process started, fell back to
 * adapter-node's default port 3000, and every request ended in 502.3 (0x800705b4, a timeout)
 * while IIS waited on a port nothing was listening on.
 *
 * The handler also sets HTTP_PLATFORM_PORT directly in the process environment, which does
 * arrive, so this copies it into PORT before loading the real server. Outside IIS the variable
 * is absent and PORT (or the 3000 default) applies as usual.
 */
const port = process.env.HTTP_PLATFORM_PORT;
if (port) process.env.PORT = port;

console.log(`[server] HTTP_PLATFORM_PORT=${port ?? '(not set)'} → PORT=${process.env.PORT ?? '(default)'}`);

await import('./build/index.js');
