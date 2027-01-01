import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

const isCrossDriveNodeModulesJunction = (() => {
  if (process.platform !== "win32") return false;
  try {
    const cwd = process.cwd();
    const realNm = fs.realpathSync(path.join(cwd, "node_modules"));
    return path.parse(realNm).root.toLowerCase() !== path.parse(cwd).root.toLowerCase();
  } catch {
    return false;
  }
})();

const nextConfig: NextConfig = {
  ...(process.env.BUILD_STANDALONE === "true" ? { output: "standalone" } : {}),
  // Keep .next inside the project so Node.js can resolve node_modules from
  // compiled bundle paths. OneDrive-related issues are addressed separately:
  //   • EPERM rename failures in cache/webpack/ → solved by webpack memory cache below
  //   • EINVAL symlink (.next/types/link.d.ts) → solved by disabling typedRoutes below
  // Override via NEXT_DIST_DIR env var if you need a custom output location.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  // Local OCR / document-parsing libs must be require()d from node_modules at
  // runtime, not bundled — they load internal worker scripts / native binaries
  // by relative path (e.g. tesseract.js → src/worker-script/node/index.js).
  // Bundling rewrites those paths to .next/... which does not exist →
  // "Cannot find module '.next/worker-script/node/index.js'".
  serverExternalPackages: [
    "tesseract.js",
    "pdf-parse",
    "pdfjs-dist",
    "sharp",
    "@napi-rs/canvas",
  ],
  // typedRoutes disabled: enabling it creates a .next/types/link.d.ts symlink
  // which OneDrive cannot sync (EINVAL). Disable to keep .next inside the project.
  typedRoutes: false,
  onDemandEntries: {
    maxInactiveAge: 60 * 1000,
    pagesBufferLength: 5,
  },
  async redirects() {
    return [
      {
        // old "Scan / Upload Document" link (?target=purchase_orders is carried over): the intake page is Document Intelligence
        source: "/dashboard/smart-operations/intake",
        destination: "/dashboard/document-intelligence",
        permanent: false,
      },
      {
        source: "/dashboard/super",
        destination: "/dashboard/super-admin",
        permanent: false,
      },
      {
        source: "/dashboard/journal",
        destination: "/dashboard/journal/sales-order-payment/advance",
        permanent: false,
      },
      {
        source: "/dashboard/journal/sales-order-payment",
        destination: "/dashboard/journal/sales-order-payment/advance",
        permanent: false,
      },
      {
        source: "/dashboard/journal/purchase-order-payment",
        destination: "/dashboard/journal/purchase-order-payment/advance",
        permanent: false,
      },
      {
        source: "/dashboard/ledgers",
        destination: "/dashboard/ledger",
        permanent: false,
      },
      {
        source: "/dashboard/cash-entry",
        destination: "/dashboard/roznamcha/cash-entry",
        permanent: false,
      },
      {
        source: "/dashboard/daily-payment",
        destination: "/dashboard/roznamcha/cash-entry",
        permanent: false,
      },
      {
        source: "/dashboard/daily-payment-entry",
        destination: "/dashboard/roznamcha/cash-entry",
        permanent: false,
      },
      {
        source: "/dashboard/settings/users",
        destination: "/dashboard/users",
        permanent: false,
      },
      {
        source: "/dashboard/inventory/warehouses",
        destination: "/dashboard/settings/warehouse",
        permanent: false,
      },
      {
        source: "/dashboard/shipping-line/transfer-center",
        destination: "/dashboard/transfer-center",
        permanent: false,
      },
      {
        source: "/dashboard/roznamcha/daily-payment",
        destination: "/dashboard/roznamcha/cash-entry",
        permanent: false,
      },
      {
        source: "/dashboard/exchange-rates",
        destination: "/dashboard/reports/exchange-rate",
        permanent: false,
      },
      {
        // Legacy Daily Exchange Rate link used by Cash Entry warning.
        source: "/dashboard/currency/daily-rates",
        destination: "/dashboard/reports/exchange-rate",
        permanent: false,
      },
      {
        source: "/dashboard/settings/daily-rates",
        destination: "/dashboard/reports/exchange-rate",
        permanent: false,
      },
      {
        source: "/dashboard/new-entry/advance",
        destination: "/dashboard/journal/sales-order-payment/advance",
        permanent: false,
      },
      {
        source: "/dashboard/sales/payment",
        destination: "/dashboard/journal/sales-order-payment/advance",
        permanent: false,
      },
      {
        source: "/dashboard/sales/reports",
        destination: "/dashboard/reports/sales",
        permanent: false,
      },
      {
        source: "/dashboard/containers",
        destination: "/dashboard/shipping-line",
        permanent: false,
      },
      {
        source: "/dashboard/banks",
        destination: "/dashboard/settings/banks",
        permanent: false,
      },
      {
        source: "/dashboard/users/new",
        destination: "/dashboard/new-entry/users/registration",
        permanent: false,
      },
      {
        source: "/dashboard/users/credentials-pdf",
        destination: "/dashboard/new-entry/users/credentials-pdf",
        permanent: false,
      },
      {
        source: "/dashboard/communication/whatsapp",
        destination: "/dashboard/communication-center",
        permanent: false,
      },
      {
        source: "/dashboard/communication/email",
        destination: "/dashboard/communication-center",
        permanent: false,
      },
      {
        source: "/dashboard/communication/sms",
        destination: "/dashboard/communication-center",
        permanent: false,
      },
      {
        source: "/dashboard/translations",
        destination: "/dashboard/settings/translations",
        permanent: false,
      },
      {
        source: "/dashboard/purchase/local-purchases",
        destination: "/dashboard/purchase/local-purchase",
        permanent: false,
      },
      {
        source: "/dashboard/purchase/new-purchase-booking",
        destination: "/dashboard/purchase",
        permanent: false,
      },
      {
        source: "/dashboard/purchase/purchase-booking-demo",
        destination: "/dashboard/purchase/new-purchase-booking-order",
        permanent: false,
      },
      {
        source: "/dashboard/settlement-reconciliation",
        destination: "/dashboard/settlement",
        permanent: false,
      },
      {
        source: "/dashboard/document-management",
        destination: "/dashboard/documents",
        permanent: false,
      },
      {
        source: "/dashboard/document-intake",
        destination: "/dashboard/document-intelligence",
        permanent: false,
      },
      {
        source: "/dashboard/general-office/attendance",
        destination: "/dashboard/general-office/leave-attendance",
        permanent: false,
      },
      {
        source: "/dashboard/banks",
        destination: "/dashboard/settings/bank",
        permanent: false,
      },
      {
        source: "/dashboard/settings/banks",
        destination: "/dashboard/settings/bank",
        permanent: false,
      },
      {
        source: "/dashboard/settings/warehouses",
        destination: "/dashboard/settings/warehouse",
        permanent: false,
      },
      {
        source: "/dashboard/warehouses",
        destination: "/dashboard/settings/warehouse",
        permanent: false,
      },
      {
        source: "/dashboard/accounting/ledgers",
        destination: "/dashboard/ledger",
        permanent: false,
      },
      {
        source: "/dashboard/accounting/journal-entries",
        destination: "/dashboard/roznamcha",
        permanent: false,
      },
      {
        source: "/dashboard/ai",
        destination: "/dashboard/ai-entry/voice-text",
        permanent: false,
      },
      {
        source: "/dashboard/ai-calls",
        destination: "/dashboard/customer-inquiries",
        permanent: false,
      },
      {
        source: "/dashboard/reports/ledger",
        destination: "/dashboard/ledger/general-report",
        permanent: false,
      },
      {
        source: "/dashboard/ledger/branch/detailed",
        destination: "/dashboard/ledger/detailed",
        permanent: false,
      },
      // 404 fix list (19 Dec 2026): routes referenced in code/permission map that had no page.
      { source: "/dashboard/activity-logs", destination: "/dashboard/audit-monitoring", permanent: false },
      { source: "/dashboard/admin", destination: "/dashboard/super-admin", permanent: false },
      { source: "/dashboard/ai-entry", destination: "/dashboard/ai-entry/messages", permanent: false },
      { source: "/dashboard/audit", destination: "/dashboard/audit-monitoring", permanent: false },
      { source: "/dashboard/bl-entry", destination: "/dashboard/shipping-line/bl-entry", permanent: false },
      { source: "/dashboard/branch", destination: "/dashboard/city", permanent: false },
      { source: "/dashboard/clearing", destination: "/dashboard/clearing-agent", permanent: false },
      { source: "/dashboard/communication", destination: "/dashboard/communication-center", permanent: false },
      { source: "/dashboard/customs-clearance", destination: "/dashboard/clearing-agent/clearing-workspace", permanent: false },
      { source: "/dashboard/expenses", destination: "/dashboard/expenses/purchase", permanent: false },
      { source: "/dashboard/general-office", destination: "/dashboard/general-office/employees", permanent: false },
      { source: "/dashboard/manifest", destination: "/dashboard/logistics", permanent: false },
      { source: "/dashboard/messages", destination: "/dashboard/messages/email", permanent: false },
      { source: "/dashboard/new-entry/users", destination: "/dashboard/new-entry/users/all", permanent: false },
      { source: "/dashboard/permissions", destination: "/dashboard/permissions/control-center", permanent: false },
      { source: "/dashboard/roznamcha/reports", destination: "/dashboard/roznamcha/reports/all", permanent: false },
      { source: "/dashboard/shipping-clearing", destination: "/dashboard/logistics", permanent: false },
      { source: "/dashboard/shipping", destination: "/dashboard/logistics", permanent: false },
      { source: "/dashboard/purchase/confirm-purchase", destination: "/dashboard/purchase/purchase-confirm", permanent: false },
      { source: "/dashboard/tax", destination: "/dashboard/settings/tax", permanent: false },
      // /public-mail/* was an earlier, disconnected public-webmail build (no
      // password field on registration, backed by erp_public_mail_users, which
      // has 0 rows — no real accounts to migrate). The live, working
      // implementation is /mail/* (public_mail_users, real registered users).
      // Redirect rather than leave a dead-end registration flow reachable.
      {
        source: "/public-mail",
        destination: "/mail",
        permanent: false,
      },
      {
        source: "/public-mail/register",
        destination: "/mail/register",
        permanent: false,
      },
      {
        source: "/public-mail/login",
        destination: "/mail/login",
        permanent: false,
      },
      {
        source: "/public-mail/inbox",
        destination: "/mail/inbox",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/_next/static/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: process.env.NODE_ENV === "production"
              ? "public, max-age=31536000, immutable"
              : "no-store, no-cache, must-revalidate",
          },
        ],
      },
      {
        // printed papers open in windows and saved files of their own, which read these fonts from the ERP
        source: "/fonts/:path*",
        headers: [{ key: "Access-Control-Allow-Origin", value: "*" }, { key: "Cache-Control", value: "public, max-age=2592000" }],
      },
      {
        source: "/dashboard/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, proxy-revalidate" },
          { key: "Pragma", value: "no-cache" },
          { key: "Expires", value: "0" },
        ],
      },
    ];
  },
  experimental: {
    // forbidden() + app/forbidden.tsx: a route the login may not open answers 403, not a hidden menu entry
    authInterrupts: true,
    // workerThreads: true reintroduces the exact DataCloneError this project's
    // build-worker-sanitizer.cjs was written to work around (confirmed live on
    // the VPS build: DATA_CLONE_ERR: 25) — keep it false. preloadEntriesOnStart
    // reverted alongside it since the two were changed together without being
    // validated against the actual VPS build environment.
    preloadEntriesOnStart: true,
    webpackBuildWorker: false,
    // the build grew past the memory of the server (1-Jan-2027: killed there, fine on GitHub): webpack lets go of what it has already written
    webpackMemoryOptimizations: true,
    workerThreads: false,
    serverActions: {
      bodySizeLimit: "100mb",
    },
    // Valid runtime keys in Next 15.5 (raise the proxy/middleware body limit for
    // large scan/PDF uploads) but absent from the shipped ExperimentalConfig
    // type — spread an untyped object so `tsc --noEmit` stays green.
    ...({ middlewareClientMaxBodySize: "100mb" } as Record<string, unknown>),
  },
  webpack: (config, { dev }) => {
    // When node_modules is a Windows junction pointing to another drive (e.g. B:\ -> D:\),
    // keep module & loader resolution on the workspace drive so relative client paths succeed.
    if (isCrossDriveNodeModulesJunction) {
      config.resolve = {
        ...config.resolve,
        symlinks: false,
      };
      config.resolveLoader = {
        ...config.resolveLoader,
        symlinks: false,
      };
    }

    // Extend Webpack chunk loading timeout from default 12s to 60s to prevent script timeout errors
    config.output = {
      ...config.output,
      chunkLoadTimeout: 60000,
    };

    if (dev) {
      config.cache = { type: "memory" };
    } else {
      config.devtool = false;
      // every release builds into a new folder, so a cache is never read again and only costs memory
      config.cache = false;
    }

    config.infrastructureLogging = {
      ...config.infrastructureLogging,
      level: "error",
    };

    return config;
  },
};

export default nextConfig;
