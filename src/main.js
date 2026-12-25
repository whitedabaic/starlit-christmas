import { App } from "./app/App.js";
import { mulberry32 } from "./core/utils.js";

// Optional deterministic seed for verification screenshots and automated tests.
try {
  const seed = Number(new URLSearchParams(window.location.search).get("seed"));
  if (Number.isFinite(seed) && seed !== 0) Math.random = mulberry32(seed >>> 0);
} catch {
  /* ignore malformed search */
}

const app = new App();
window.__starlitApp = app;
app.init();

window.addEventListener("beforeunload", () => {
  app.dispose();
});
