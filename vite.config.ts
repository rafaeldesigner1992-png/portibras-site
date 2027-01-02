import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

// Número da versão (o maior de src/lib/changelog.json, a mesma lista da tela "Versões"), commit e data/hora do build, mostrados no topo do painel.
const changelog = JSON.parse(readFileSync(resolve(__dirname, "src/lib/changelog.json"), "utf8")) as { numero: number }[];
const versao = Math.max(...changelog.map((v) => v.numero));
const commit = (process.env.VERCEL_GIT_COMMIT_SHA ?? (() => { try { return execSync("git rev-parse HEAD").toString().trim(); } catch { return ""; } })()).slice(0, 7);
const build = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default defineConfig({
  define: { __APP_VERSAO__: JSON.stringify(versao), __APP_COMMIT__: JSON.stringify(commit), __APP_BUILD__: JSON.stringify(build) },
  plugins: [
    TanStackRouterVite({ routesDirectory: "./src/routes", generatedRouteTree: "./src/routeTree.gen.ts", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
  ],
  build: {
    rollupOptions: {
      // Duas páginas: o sistema (index.html) e o link público de entrega (entrega.html), sem código em comum de login.
      input: { main: resolve(__dirname, "index.html"), entrega: resolve(__dirname, "entrega.html") },
    },
  },
});
