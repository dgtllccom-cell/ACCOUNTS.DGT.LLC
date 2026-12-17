import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./design-system.css";
import "./cash-entry-styles.css";
import { GoogleTranslateScript } from "@/components/layout/google-translate-script";
import { PdfPreviewModal } from "@/components/ui/pdf-preview-modal";
import { GlobalHoverDetails } from "@/components/ui/global-hover-details";
import { NumericInputLocaleGuard } from "@/components/i18n/numeric-input-locale-guard";
import { legacyThemeMode, themeModes } from "@/lib/ui/theme-modes";
import { getRequestLanguage } from "@/lib/i18n/server";
import { getHtmlLanguage, getLanguageDirection } from "@/lib/i18n/languages";
import { ServerLanguageProvider } from "@/lib/i18n/use-active-language";

/** iPhone / iPad launch screens, portrait: CSS width × height @ pixel ratio (matches SPLASHES in the generator script). */
const APPLE_STARTUP_IMAGES = [
  [375, 667, 2], [414, 896, 2], [390, 844, 3], [393, 852, 3], [430, 932, 3], [820, 1180, 2], [834, 1194, 2], [1024, 1366, 2],
].map(([w, h, r]) => ({
  url: `/app/splash-${w}x${h}@${r}x.png`,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
}));

export const metadata: Metadata = {
  applicationName: "Damaan Business Group",
  title: {
    default: "Damaan Business Group",
    template: "%s | Damaan Business Group"
  },
  description: "Damaan Business Group (DGT.LLC) Multi-country ERP for accounts, ledgers, purchases, sales, roznamcha, stock, and reports.",
  manifest: "/manifest.webmanifest",
  // square PNG icons and iPhone / iPad launch screens (scripts/generate-web-app-assets.mjs). The logo file itself is a
  // non-square JPEG, which iOS cropped on the home screen; without launch screens the app opened on a white page.
  icons: {
    icon: [{ url: "/app/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/app/icon-180.png", sizes: "180x180", type: "image/png" }]
  },
  appleWebApp: {
    capable: true,
    title: "DGT Group",
    statusBarStyle: "default",
    startupImage: APPLE_STARTUP_IMAGES
  },
  formatDetection: {
    telephone: false
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#0f3ea8"
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Server-rendered from the same erp_lang cookie the inline script below treats as
  // authoritative. Without this, <html> was hardcoded to lang="en" with no dir attribute —
  // correct on first paint (the inline script fixes it up before hydration) but every
  // subsequent router.refresh() (e.g. after switching language in Settings) re-renders this
  // Server Component and reconciles <html> back to the hardcoded en/no-dir values, silently
  // discarding the RTL the user just switched to.
  const lang = await getRequestLanguage();
  const dir = getLanguageDirection(lang);
  return (
    <html lang={getHtmlLanguage(lang)} dir={dir} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* Every UI font, requested once (the per-language choice lives in globals.css → --font-arabic). */}
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=Noto+Sans+Arabic:wght@300;400;500;600;700;800&family=Noto+Sans:wght@300;400;500;600;700;800&family=Noto+Nastaliq+Urdu:wght@400;500;600;700&family=Cairo:wght@400;500;600;700;800&family=Vazirmatn:wght@400;500;600;700;800&family=Noto+Naskh+Arabic:wght@400;600;700&display=swap"
          rel="stylesheet"
        />
        <script
          // Runs before React hydrates to avoid theme/lang flash.
          // We keep this small and dependency-free (no next-themes).
          dangerouslySetInnerHTML={{
            __html: `
(() => {
  try {
    const allowedColors = new Set(['purple','blue','green','gold','cyan','red','teal','pink','navy','slate','mint','peach','lavender']);
    const storedColor = localStorage.getItem('erp_color');
    const color = (storedColor && allowedColors.has(storedColor)) ? storedColor : 'purple';
    document.documentElement.classList.remove(...Array.from(allowedColors, c => 'theme-' + c));
    document.documentElement.classList.add('theme-' + color);
  } catch {}
  try {
    const legacyTheme = localStorage.getItem('erp_theme');
    const storedThemeMode = localStorage.getItem('erp_theme_mode');
    const allowedModes = new Set(${JSON.stringify(themeModes.map((mode) => mode.id))});
    const legacyValue = ${JSON.stringify(legacyThemeMode(null))};
    const mode = (storedThemeMode && allowedModes.has(storedThemeMode))
      ? storedThemeMode
      : (legacyTheme === 'dark' || legacyTheme === 'light')
        ? (legacyTheme === 'dark' ? 'night' : 'day')
        : legacyValue;
    document.documentElement.classList.remove('theme-night','theme-day','theme-soft','theme-green-business','theme-system');
    // 'system' follows the device: dark at night (dark OS setting), white in daytime
    const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = mode === 'night' || (mode === 'system' && sysDark);
    document.documentElement.classList.add('theme-' + (mode === 'green' ? 'green-business' : mode));
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.dataset.erpThemeMode = mode;
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    if (mode === 'system' && window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function (e) {
        if (document.documentElement.dataset.erpThemeMode !== 'system') return;
        document.documentElement.classList.toggle('dark', e.matches);
        document.documentElement.style.colorScheme = e.matches ? 'dark' : 'light';
      });
    }
    if (storedThemeMode !== mode) localStorage.setItem('erp_theme_mode', mode);
    document.cookie = 'erp_theme_mode=' + encodeURIComponent(mode) + '; Path=/; Max-Age=' + (60 * 60 * 24 * 365) + '; SameSite=Lax';
  } catch {}
  try {
    const rtl = new Set(['ar','ur','fa','ps']);
    const allowedLangs = new Set(['en','ar','ur','fa','ps']);
    // The cookie (erp_lang) is what server components read via getRequestLanguage() to
    // decide what language to fetch/render page data in — it is the only language source
    // visible to SSR. localStorage is a client-only cache. If the two ever drift apart
    // (localStorage cleared, a new browser profile/tab, manual edits) the page would
    // render with server-fetched data in one language and client-rendered chrome in
    // another. Treat the cookie as authoritative and self-heal localStorage to match it
    // on every load, so there is exactly one active-language source in practice.
    var cookieMatch = document.cookie.match(/(?:^|; )erp_lang=([^;]*)/);
    var cookieLang = cookieMatch ? decodeURIComponent(cookieMatch[1]) : null;
    const storedLang = localStorage.getItem('erp_lang');
    const lang = (cookieLang && allowedLangs.has(cookieLang)) ? cookieLang
      : (storedLang && allowedLangs.has(storedLang)) ? storedLang
      : 'en';
    if (storedLang !== lang) localStorage.setItem('erp_lang', lang);
    if (cookieLang !== lang) document.cookie = 'erp_lang=' + encodeURIComponent(lang) + '; Path=/; Max-Age=' + (60 * 60 * 24 * 365) + '; SameSite=Lax';
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl.has(lang) ? 'rtl' : 'ltr';
  } catch {}
  try {
    var isLocalDev = ['localhost', '127.0.0.1', '0.0.0.0'].indexOf(location.hostname) !== -1;
    if (isLocalDev && 'serviceWorker' in navigator) {
      // Actively unregister in local dev instead of just skipping registration --
      // an already-registered SW from a previous session keeps controlling the page
      // (SW registration is origin-scoped, not tab-scoped, and re-registers itself
      // on every load via this same script) and its cache can silently serve stale
      // HTML/RSC payloads for a route even after the dev server has rebuilt with
      // new code, in a way that survives hard reloads and brand new tabs alike.
      navigator.serviceWorker.getRegistrations().then(function(regs) {
        regs.forEach(function(r) { r.unregister().catch(function() {}); });
      }).catch(function() {});
      if (window.caches && caches.keys) {
        caches.keys().then(function(keys) {
          keys.forEach(function(k) { caches.delete(k).catch(function() {}); });
        }).catch(function() {});
      }
    } else if (window.isSecureContext && 'serviceWorker' in navigator) {
      window.addEventListener('load', function() {
        try {
          navigator.serviceWorker.register('/sw.js').catch(function() {});
        } catch(swErr) {}
      });
    }
  } catch {}
  try {
    var handleChunkErr = function(err) {
      try {
        var str = '';
        if (typeof err === 'string') str = err;
        else if (err && typeof err === 'object') str = err.message || err.name || String(err);
        if (str && (str.indexOf('Loading chunk') !== -1 || str.indexOf('ChunkLoadError') !== -1 || str.indexOf('failed to fetch') !== -1 || str.indexOf('Failed to fetch dynamically imported module') !== -1)) {
          if ('caches' in window) {
            caches.keys().then(function(keys) { keys.forEach(function(k) { caches.delete(k); }); }).catch(function() {});
          }
          if ('serviceWorker' in navigator) {
            navigator.serviceWorker.getRegistrations().then(function(regs) { regs.forEach(function(r) { r.unregister(); }); }).catch(function() {});
          }
          var countKey = 'erp_auto_chunk_cnt';
          var tsKey = 'erp_auto_chunk_ts';
          var now = Date.now();
          var lastTs = parseInt(sessionStorage.getItem(tsKey) || '0', 10);
          var count = parseInt(sessionStorage.getItem(countKey) || '0', 10);
          if (now - lastTs > 15000) count = 0;
          if (count < 3) {
            sessionStorage.setItem(countKey, String(count + 1));
            sessionStorage.setItem(tsKey, String(now));
            var currentPath = window.location.pathname;
            var currentSearch = window.location.search || '';
            var cleanSearch = currentSearch.replace(/[\?&]_v=\d+/, '').replace(/^&/, '');
            var sep = cleanSearch.indexOf('?') !== -1 || cleanSearch.length > 0 ? '&' : '?';
            var finalUrl = currentPath + (cleanSearch ? (cleanSearch.charAt(0) === '?' ? cleanSearch : '?' + cleanSearch) + '&' : '?') + '_v=' + now;
            window.location.replace(finalUrl);
          }
        }
      } catch (inner) {}
    };
    window.addEventListener('error', function(e) { handleChunkErr(e ? (e.message || e.error) : null); }, true);
    window.addEventListener('unhandledrejection', function(e) { handleChunkErr(e ? e.reason : null); }, true);
  } catch {}
})();
            `.trim()
          }}
        />
      </head>
      <body suppressHydrationWarning>
        <ServerLanguageProvider initialLang={lang}>
          <GoogleTranslateScript />
          {children}
          <PdfPreviewModal />
          <GlobalHoverDetails />
          <NumericInputLocaleGuard />
        </ServerLanguageProvider>
      </body>
    </html>
  );
}
