import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { componentTagger } from "lovable-tagger";

// The existing migration plan excludes the legacy MCP Edge Function from the
// first cutover. Normal CRM builds must not load its build plugin or regenerate
// its server entrypoint. Retain the explicitly selected developer workflow only.
// This is not a change to the deployed legacy Edge Function.
export default defineConfig(async ({ mode, command }) => {
  const legacyMcp = command === "serve" && mode === "development" &&
    process.env.BITO_LEGACY_MCP_DEV_ENABLED === "true"
    ? (await import("@lovable.dev/mcp-js/stacks/supabase/vite")).mcpPlugin()
    : false;
  return {
    server: {
      host: "::",
      port: 8080,
      hmr: { overlay: false },
    },
    plugins: [react(), mode === "development" && componentTagger(), legacyMcp].filter(Boolean),
    resolve: {
      alias: { "@": path.resolve(__dirname, "./src") },
    },
  };
});
