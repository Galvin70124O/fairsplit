import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// /api goes to the API server, so in dev the session cookie is same-origin, exactly like production.
export default defineConfig({ plugins: [react()], server: { port: 5173, proxy: { "/api": "http://localhost:4000" } } });
