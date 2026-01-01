import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

// Debug: identify any accidental calls to localhost (resource loads or fetch)
const LOCALHOST_RE = /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:\d+)?\//i;

// Capture failed resource loads (img, script, link, etc.)
window.addEventListener(
  "error",
  (event) => {
    const target = event.target as unknown as { tagName?: string; src?: string; href?: string };
    const url = target?.src || target?.href;
    if (url && LOCALHOST_RE.test(url)) {
      // Use error level so it shows up even when DevTools hides warnings/info
      // eslint-disable-next-line no-console
      console.error("[debug][resource-error->localhost]", target?.tagName, url);
    }
  },
  true
);

// Capture fetch calls
const originalFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  if (LOCALHOST_RE.test(url)) {
    // eslint-disable-next-line no-console
    console.error("[debug][fetch->localhost]", url, init?.method || "GET", new Error().stack);
  }
  return originalFetch(input as any, init);
};

// Capture DOM attribute assignments that could trigger resource loads (img/script/link/iframe/form)
const originalSetAttribute = Element.prototype.setAttribute;
Element.prototype.setAttribute = function (name: string, value: string) {
  try {
    const lower = String(name).toLowerCase();
    const v = typeof value === "string" ? value : String(value);
    if ((lower === "src" || lower === "href" || lower === "action") && LOCALHOST_RE.test(v)) {
      // eslint-disable-next-line no-console
      console.error(
        "[debug][setAttribute->localhost]",
        (this as any)?.tagName,
        lower,
        v,
        new Error().stack
      );
    }
  } catch {
    // ignore
  }
  return originalSetAttribute.call(this, name, value);
};

// Capture XMLHttpRequest calls (some libs still use XHR)
const OriginalXHR = window.XMLHttpRequest;
class DebugXHR extends OriginalXHR {
  open(
    method: string,
    url: string | URL,
    isAsync?: boolean,
    username?: string | null,
    password?: string | null
  ) {
    const asString = typeof url === "string" ? url : url.toString();
    if (LOCALHOST_RE.test(asString)) {
      // eslint-disable-next-line no-console
      console.error("[debug][xhr->localhost]", method, asString, new Error().stack);
    }
    return super.open(method, url as any, isAsync as any, username as any, password as any);
  }
}
(window as any).XMLHttpRequest = DebugXHR;

// Best-effort: prevent stale Service Worker / cache from serving old bundles
// (can cause old API URLs like localhost:5000 to persist)
(async () => {
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      if (regs.length) {
        // eslint-disable-next-line no-console
        console.warn("[debug] Unregistering service workers:", regs.length);
        await Promise.all(regs.map((r) => r.unregister()));
      }
    }

    if ("caches" in window) {
      const keys = await caches.keys();
      if (keys.length) {
        // eslint-disable-next-line no-console
        console.warn("[debug] Clearing CacheStorage:", keys);
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    }
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn("[debug] SW/cache cleanup failed", e);
  }
})();

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
