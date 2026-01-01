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
      // eslint-disable-next-line no-console
      console.warn("[debug][resource-error]", target?.tagName, url);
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
    console.warn("[debug][fetch->localhost]", url, init?.method || "GET", new Error().stack);
  }
  return originalFetch(input as any, init);
};

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
