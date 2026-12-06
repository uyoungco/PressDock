import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react(), tailwindcss()],
  // Android 的原生启动检查与 Tailwind v4 的最低 Chromium 版本保持一致。
  build: {
    target:
      process.env.VITE_PRESSDOCK_PLATFORM === "android"
        ? "chrome111"
        : undefined,
  },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    restoreMocks: true,
    // 限制并发 worker 数并放宽单测超时，避免全量并行时多路由懒加载争抢 CPU 导致偶发超时。
    maxWorkers: 4,
    testTimeout: 15_000,
    exclude: [
      "**/node_modules/**",
      "**/src-tauri/**",
      "**/.tools/**",
      "scripts/**",
      "workers/**",
    ],
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**", "**/.tools/**"],
    },
  },
}));
