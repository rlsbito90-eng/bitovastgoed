import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// Dedicated build: no CRM entrypoint, public directory, service worker or MCP plugin.
export default defineConfig({
  root: path.resolve(__dirname, 'portal'),
  envDir: __dirname,
  publicDir: false,
  plugins: [react()],
  build: { outDir: path.resolve(__dirname, 'dist-portal'), emptyOutDir: true },
  server: { port: 8081, strictPort: true },
});
