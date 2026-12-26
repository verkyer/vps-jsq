import { defineConfig } from 'vite';
import { cardResponse } from './src/card.js';

function serveCard(server) {
  server.middlewares.use(async (req, res, next) => {
    const card = cardResponse(new URL(req.url, 'http://localhost'), req.method);
    if (!card) return next();
    res.writeHead(card.status, Object.fromEntries(card.headers));
    res.end(await card.text());
  });
}

export default defineConfig({
  root: '.',
  plugins: [{ name: 'svg-card', configureServer: serveCard, configurePreviewServer: serveCard }],
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  }
});
