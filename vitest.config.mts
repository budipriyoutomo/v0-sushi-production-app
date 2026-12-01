import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"
import { fileURLToPath } from "node:url"

// Jam dinding dibentuk dengan zona waktu perangkat (lib/date-time.ts,
// lib/time-slot.ts). Dikunci di sini supaya hasil test tidak bergantung pada
// mesin yang menjalankannya. Worker mewarisi env proses ini.
process.env.TZ = "Asia/Jakarta"

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Mirror the tsconfig "@/*" -> "./*" path alias.
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["tests/**/*.{test,spec}.{ts,tsx}"],
    setupFiles: ["tests/setup.ts"],
  },
})
