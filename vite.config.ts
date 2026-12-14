import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

const dir = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": dir("./src"), "@shared": dir("./shared") } },
  // The API compares Origin with Host, so the original Host has to reach it.
  server: { proxy: { "/api": { target: "http://127.0.0.1:3000", changeOrigin: false } } },
})
