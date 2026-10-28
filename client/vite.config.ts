import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";

// Gives dist/sw.js a per-build id (Render's commit, else the build time), so each deploy ships a changed service
// worker that replaces the old one and its cache (see public/sw.js).
function serviceWorkerVersion(): Plugin {
  let outDir = "dist";
  return {
    name: "fairsplit-sw-version",
    apply: "build",
    configResolved(c) { outDir = path.resolve(c.root, c.build.outDir); },
    writeBundle() {
      const file = path.join(outDir, "sw.js");
      const id = (process.env.RENDER_GIT_COMMIT || "").slice(0, 12) || Date.now().toString(36);
      const src = fs.readFileSync(file, "utf8");
      if (!src.includes("__BUILD_ID__")) throw new Error("public/sw.js lost its __BUILD_ID__ placeholder");
      fs.writeFileSync(file, src.replace("__BUILD_ID__", id));
    },
  };
}

// /api goes to the API server, so in dev the session cookie is same-origin, exactly like production.
export default defineConfig({ plugins: [react(), serviceWorkerVersion()], server: { port: 5173, proxy: { "/api": "http://localhost:4000" } } });
