import localFont from "next/font/local";

// Angular and technical for the HUD, a heavy face for the callouts, a mono for
// every number on screen. Read off disk so a build never waits on a font host.

export const gaDisplay = localFont({
  src: [
    { path: "../../../public/fonts/chakra-petch-500.woff2", weight: "500", style: "normal" },
    { path: "../../../public/fonts/chakra-petch-600.woff2", weight: "600", style: "normal" },
    { path: "../../../public/fonts/chakra-petch-700.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  variable: "--font-ga-display",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const gaHeavy = localFont({
  src: "../../../public/fonts/archivo-black-400.woff2",
  weight: "400",
  display: "swap",
  variable: "--font-ga-heavy",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const gaMono = localFont({
  src: "../../../public/fonts/geist-mono-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-ga-mono",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});
