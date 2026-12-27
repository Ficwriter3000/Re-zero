import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import versions from "./version.json";
import { CARD_ARTS } from "./src/reigns/cards";

function injectServiceWorker(code: string): string {
  return code
    .replaceAll("__CACHE_VERSION__", versions.cacheVersion)
    .replaceAll("__ASSET_VERSION__", versions.assetVersion)
    .replaceAll("__CARD_ARTS__", JSON.stringify(CARD_ARTS));
}

function serviceWorkerVersion(): Plugin {
  return {
    name: "service-worker-version",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split("?")[0] !== "/sw.js") {
          next();
          return;
        }
        const raw = readFileSync("public/sw.js", "utf8");
        res.setHeader("Content-Type", "text/javascript");
        res.setHeader("Cache-Control", "no-store");
        res.end(injectServiceWorker(raw));
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split("?")[0];
        if (path !== "/version.json" && path !== "/sw.js") {
          next();
          return;
        }
        res.setHeader("Cache-Control", "no-store");
        next();
      });
    },
    closeBundle() {
      writeFileSync("dist/version.json", readFileSync("version.json", "utf8"));
      const built = "dist/sw.js";
      if (!existsSync(built)) return;
      writeFileSync(built, injectServiceWorker(readFileSync(built, "utf8")));
    },
  };
}

export default defineConfig({
  base: "./",
  server: { host: "127.0.0.1" },
  plugins: [serviceWorkerVersion()],
});
