// next/font only works inside the Next.js compiler (it is replaced at build time). Vitest imports modules such as
// app/layout.tsx directly, so this stub stands in for `next/font/local` there: same shape, no font files read.
type LocalFontOptions = { variable?: string };
export default function localFont(options: LocalFontOptions = {}) {
  const name = (options.variable ?? "--font-stub").replace(/^--/, "");
  return { className: `__className_${name}`, variable: `__variable_${name}`, style: { fontFamily: name } };
}
