import { defineConfig } from 'vite';
import { createHaMiddleware } from './server/haProxy.mjs';

function haProxyPlugin() {
  const middleware = createHaMiddleware();
  return {
    name: 'ha-funky-town-proxy',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [haProxyPlugin()],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    chunkSizeWarningLimit: 900,
  },
});
