// Vite config for the PMS frontend — a TanStack Start (SSR) app that builds to a
// Cloudflare Worker (see wrangler.jsonc → main: src/server.ts).
//
// This is hand-assembled; it replaces the former @lovable.dev/vite-tanstack-config
// preset. The plugin set, dedupe list, env injection, and Cloudflare/Nitro build
// below reproduce that preset's behavior, minus its Lovable editor/sandbox-only
// pieces (component tagger, HMR gate, dev-server bridge, asset proxy, sandbox
// port/host detection).
import { defineConfig, loadEnv, type PluginOption } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";

export default defineConfig(async ({ command, mode }) => {
  const isDevBuild = command === "build" && mode === "development";

  // Mirror VITE_* into `define` so every build environment (client + SSR + server)
  // sees the same values. Vite injects them into the client automatically; this
  // keeps the SSR/server environments consistent too.
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const define: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    define[`import.meta.env.${key}`] = JSON.stringify(value);
  }

  const plugins: PluginOption[] = [
    tailwindcss(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({
      // Fail the build if client code imports a server-only module.
      importProtection: {
        behavior: "error",
        client: { files: ["**/server/**"], specifiers: ["server-only"] },
      },
      // Route the framework's server entry to our src/server.ts SSR wrapper.
      server: { entry: "server" },
    }),
  ];

  // Nitro produces the Cloudflare Worker (dist/server) + client assets
  // (dist/client). Build-only, and lazily imported so dev never loads it.
  if (command === "build") {
    const { nitro } = await import("nitro/vite");
    plugins.push(nitro({ defaultPreset: "cloudflare-module" }));
  }

  // TanStack Start does not bundle the React plugin in this version — add it here.
  plugins.push(viteReact());

  return {
    server: { host: "::", port: 8080 },
    define,
    // Run Lightning CSS in dev too, so the dev preview matches the built output
    // (Vite otherwise uses PostCSS in dev and Lightning CSS only at build, which
    // can silently diverge on vendor-prefixed rules).
    css: { transformer: "lightningcss" },
    resolve: {
      alias: { "@": `${process.cwd()}/src` },
      // One React/Query instance across client + SSR — avoids hook/hydration bugs.
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
      ],
      ignoreOutdatedRequests: true,
    },
    // `vite build --mode development` only: keep client React in dev mode (a global
    // NODE_ENV flip would emit jsxDEV, which the react-server SSR runtime can't resolve).
    ...(isDevBuild
      ? {
          environments: {
            client: { define: { "process.env.NODE_ENV": JSON.stringify("development") } },
          },
          esbuild: { keepNames: true },
        }
      : {}),
    plugins,
  };
});
