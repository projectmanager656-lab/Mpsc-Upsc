import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: frontendRoot,
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    fs: {
      // The Vite entry document lives in this workspace package. Keeping the
      // allow list explicit prevents absolute requests for frontend/index.html
      // from being rejected when the monorepo is launched from its root.
      // Vite rejects any file path containing a colon while strict is enabled.
      // This project directory is named "Mpsc:Upsc", so the explicit allow
      // list cannot authorize frontend/index.html until strict path checking
      // is disabled. Bind the dev server to loopback above to keep this local.
      strict: false,
    },
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:5001',
        changeOrigin: true,
      },
    },
  },
});
