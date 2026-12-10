import type { MetadataRoute } from "next";
import { DEFAULT_THEME, themeFor } from "@ourly/theme";

/** Lets phones install Ourly from the browser with its own name, icon and window. */
export default function manifest(): MetadataRoute.Manifest {
  const { bg } = themeFor(DEFAULT_THEME).colors;
  return {
    name: "Ourly",
    short_name: "Ourly",
    description: "Calendar and to-dos for the whole family",
    start_url: "/calendar",
    scope: "/",
    display: "standalone",
    background_color: bg,
    theme_color: bg,
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
