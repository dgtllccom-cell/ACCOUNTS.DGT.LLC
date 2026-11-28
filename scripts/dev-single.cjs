/* eslint-disable no-console */
/**
 * Workaround for environments that block Node IPC (child_process.fork with stdio:'ipc').
 * Next.js `next dev` forks a child process with IPC; in this environment that fails with EPERM.
 *
 * This starts the Next dev server in-process by calling Next's internal `startServer`.
 *
 * Run:
 *   node scripts/dev-single.cjs
 */

const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");

function hasCrossDriveNodeModules(projectDir) {
  if (process.platform !== "win32") return false;
  try {
    const nmPath = path.join(projectDir, "node_modules");
    if (!fs.existsSync(nmPath)) return false;
    const realNm = fs.realpathSync(nmPath);
    return path.parse(realNm).root.toLowerCase() !== path.parse(projectDir).root.toLowerCase();
  } catch {
    return false;
  }
}

if (hasCrossDriveNodeModules(process.cwd()) && !process.execArgv.includes("--preserve-symlinks")) {
  const child = spawn(
    process.execPath,
    [...process.execArgv, "--preserve-symlinks", "--preserve-symlinks-main", __filename, ...process.argv.slice(2)],
    { stdio: "inherit", env: process.env },
  );
  child.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    process.exit(code ?? 0);
  });
  return;
}

async function isPortFree(hostname, port) {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", (err) => {
      if (err && err.code === "EADDRINUSE") return resolve(false);
      reject(err);
    });
    server.listen(port, hostname, () => {
      server.close(() => resolve(true));
    });
  });
}

async function main() {
  const dir = process.cwd();
  const port = Number(process.env.PORT || 3000);
  // Bind to 0.0.0.0 to listen on all network interfaces (IP 72.60.209.121, mobile devices, external computers)
  const hostname = process.env.HOSTNAME || "0.0.0.0";

  process.env.NODE_ENV = process.env.NODE_ENV || "development";
  process.env.NEXT_RUNTIME = process.env.NEXT_RUNTIME || "nodejs";
  process.env.NEXT_TELEMETRY_DISABLED = process.env.NEXT_TELEMETRY_DISABLED || "1";

  // Load .env.local / .env.development.local etc the same way Next does.
  try {
    const { loadEnvConfig } = require("@next/env");
    loadEnvConfig(dir, true);
  } catch (err) {
    console.warn("[dev-single] Failed to load env config:", err?.message || err);
  }

  const nextDir = path.join(dir, ".next");
  // Purge only when KEEP_NEXT_CACHE != "1" AND valid manifests exist.
  // Preserving the cache avoids the webpack chunk hash invalidation cascade that
  // breaks all lazy-compiled routes after the first _not-found/_error recompile.
  const prerenderManifest = path.join(nextDir, "prerender-manifest.json");
  const routesManifest = path.join(nextDir, "routes-manifest.json");
  const hasValidCache = fs.existsSync(nextDir) && fs.existsSync(prerenderManifest) && fs.existsSync(routesManifest);
  if (process.env.KEEP_NEXT_CACHE !== "1" && !hasValidCache && fs.existsSync(nextDir)) {
    try {
      fs.rmSync(nextDir, { recursive: true, force: true });
      console.log("[dev-single] Purged stale .next build cache successfully.");
    } catch (cacheErr) {
      console.warn("[dev-single] Cache purge note:", cacheErr?.message || cacheErr);
    }
  } else if (hasValidCache) {
    console.log("[dev-single] Reusing existing .next cache (prerender-manifest present).");
  }

  // Ensure .next and .next/server have type: commonjs to avoid ES Module conflicts with package.json "type": "module"
  try {
    const serverDir = path.join(nextDir, "server");
    fs.mkdirSync(serverDir, { recursive: true });
    fs.writeFileSync(path.join(nextDir, "package.json"), JSON.stringify({ type: "commonjs" }), "utf8");
    fs.writeFileSync(path.join(serverDir, "package.json"), JSON.stringify({ type: "commonjs" }), "utf8");
  } catch (pkgErr) {
    // Ignore
  }

  const { startServer } = require("next/dist/server/lib/start-server");

  const allowRetry = process.env.NEXT_DEV_ALLOW_RETRY === "1";
  if (!allowRetry) {
    const free = await isPortFree(hostname, port);
    if (!free) {
      console.error(
        `[dev-single] Port ${port} is already in use on ${hostname}. ` +
          `If a dev server is already running, stop it with: npm run dev:stop`
      );
      process.exit(1);
    }
  }

  const displayHost = hostname === "0.0.0.0" ? "localhost" : hostname;
  console.log(`[dev-single] Starting Next.js dev server on http://${displayHost}:${port}`);
  console.log(`[dev-single] Project dir: ${dir}`);
  console.log(`[dev-single] Next binary: ${path.dirname(require.resolve("next/package.json"))}`);

  await startServer({
    dir,
    port,
    hostname,
    allowRetry,
    isDev: true,
  });
}

main().catch((err) => {
  console.error("[dev-single] Failed to start:", err);
  process.exit(1);
});
