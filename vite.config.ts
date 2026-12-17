import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { getRequestListener } from '@hono/node-server';
import { ClaimStore } from './src/server/store';
import { createApiApp } from './src/server/api';

function vlaApiDevPlugin(): Plugin {
  return {
    name: 'vla-api-dev-server',
    configureServer(server) {
      const dbPath = process.env.DB_PATH ?? path.resolve(process.cwd(), 'data', 'vla_claims.sqlite');
      const store = new ClaimStore(dbPath);
      const apiApp = createApiApp(store);
      const listener = getRequestListener(apiApp.fetch);

      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/')) {
          void listener(req, res);
          return;
        }
        next();
      });

      server.httpServer?.once('close', () => {
        store.close();
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), vlaApiDevPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          supabase: ['@supabase/supabase-js'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
  server: {
    port: 3000,
    strictPort: false,
  },
});
