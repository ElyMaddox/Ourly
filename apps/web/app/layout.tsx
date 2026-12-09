import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import { DEFAULT_THEME, themeCss, themeFor, themes } from "@ourly/theme";
import "./globals.css";
import { Providers } from "./providers";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import { Analytics } from "@vercel/analytics/next";

const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree", display: "swap" });
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap", weight: ["500", "600", "700"] });

export const metadata: Metadata = {
  title: "Ourly",
  description: "Calendar and to-dos for the whole family",
  appleWebApp: { capable: true, title: "Ourly", statusBarStyle: "default" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: themeFor(DEFAULT_THEME).colors.bg };

// Apply the last-used theme before first paint so there's no flash of the default.
const keys = JSON.stringify(themes.map((t) => t.key));
const bgs = JSON.stringify(Object.fromEntries(themes.map((t) => [t.key, t.colors.bg])));
const bootScript = `try{var k=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(k&&${keys}.indexOf(k)>-1){document.documentElement.dataset.theme=k;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",${bgs}[k]);}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme={DEFAULT_THEME} className={`${figtree.variable} ${bricolage.variable}`} suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: themeCss() }} />
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body>
        <Providers>{children}</Providers>
        <Analytics />
      </body>
    </html>
  );
}
