"use client";

// ---------------------------------------------------------------------------
// A small window that stays on top of everything else on the computer.
//
// Watching a screen is for when the owner is looking at something else, and
// that is exactly when this tab is behind it. Chrome and Edge can float a real
// piece of the page (Document Picture-in-Picture); anywhere else there is no
// such window and `floatSupported()` says so, so no button is drawn for it.
// ---------------------------------------------------------------------------

interface PipApi {
  requestWindow(o: { width: number; height: number; disallowReturnToOpener?: boolean }): Promise<Window>;
}

const api = (): PipApi | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture;

export function floatSupported(): boolean {
  return api() !== undefined;
}

/** Opens it, wearing this page's own styles. Needs a click behind it. */
export async function openFloat(size: { width: number; height: number }): Promise<Window> {
  const pip = api();
  if (!pip) throw new Error("This browser can't keep a window on top. Chrome or Edge on a computer can.");
  const win = await pip.requestWindow(size);
  // Links are rewritten to full addresses: this window has no address of its
  // own to resolve "/_next/…" against, and arrived with no styles at all.
  const loading: Promise<unknown>[] = [];
  for (const el of document.querySelectorAll<HTMLLinkElement | HTMLStyleElement>('link[rel="stylesheet"], style')) {
    if (el instanceof HTMLLinkElement) {
      const link = win.document.createElement("link");
      link.rel = "stylesheet";
      link.href = el.href;
      loading.push(new Promise((done) => (link.onload = link.onerror = done)));
      win.document.head.append(link);
    } else {
      const style = win.document.createElement("style");
      style.textContent = el.textContent;
      win.document.head.append(style);
    }
  }
  await Promise.race([Promise.all(loading), new Promise((done) => setTimeout(done, 3000))]);
  // The font variables live on the wrapper of the page, the theme on <html>.
  win.document.documentElement.className = document.documentElement.className;
  const fonts = document.querySelector("[data-nj-fonts]");
  win.document.body.className = `${document.body.className} ${fonts?.className ?? ""}`;
  win.document.title = "Jarvis";
  return win;
}
