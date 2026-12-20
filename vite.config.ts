import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// BURROW_WEB_PORT moves the page, BURROW_API_PORT moves the server, and /api follows it.
// An unset or empty variable uses the default; anything that isn't a valid port stops with an error.
function port(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`${name} must be a port number from 1 to 65535, got "${raw}"`);
  return n;
}
const webPort = port("BURROW_WEB_PORT", 5173);
const apiPort = port("BURROW_API_PORT", 8787);

export default defineConfig({
  plugins: [react()],
  server: {
    port: webPort,
    // Stop instead of quietly moving to another port, so the address you open is the one you set.
    strictPort: true,
    host: "127.0.0.1",
    proxy: { "/api": `http://127.0.0.1:${apiPort}` },
  },
  test: { include: ["shared/**/*.test.ts", "server/**/*.test.ts", "src/**/*.test.ts"] },
});
