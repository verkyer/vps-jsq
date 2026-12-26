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

// 只处理构建后的首页，保留分享图片、WebP 等动态导入的独立文件。
function optimizePage(_, bundle) {
  const page = bundle['index.html'];
  const html = page.source.replace(
    /<(script|style|pre|textarea)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->|[ \t]*\r?\n\s*/gi,
    part => part.startsWith('<!--') ? '' : part.startsWith('<') ? part : ' ',
  );

  let entry = '';
  page.source = html
    .replace(/<link rel="stylesheet"[^>]* href="\/(assets\/[^" ]+\.css)">/g, (_, file) => {
      const css = bundle[file].source;
      delete bundle[file];
      return `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`;
    })
    .replace(/<script type="module"[^>]* src="\/([^" ]+\.js)"><\/script>/g, (tag, file) => {
      if (!bundle[file]?.isEntry) return tag;
      if (bundle[file].exports.length) throw new Error('入口被其他模块引用，不能直接内联');
      const js = bundle[file].code;
      delete bundle[file];
      entry += `<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>`;
      return '';
    })
    .replace('</body>', () => `${entry}</body>`);
}

export default defineConfig({
  root: '.',
  plugins: [
    { name: 'svg-card', configureServer: serveCard, configurePreviewServer: serveCard },
    {
      name: 'optimize-page',
      apply: 'build',
      enforce: 'pre',
      // 分享模块也用到周期配色，单独打包一份，避免它反向引用已内联的入口。
      resolveId(source, importer) {
        if (source === './cycles.js' && importer?.endsWith('/src/card.js')) {
          return this.resolve('./cycles.js?card', importer);
        }
      },
      generateBundle: { order: 'post', handler: optimizePage },
    },
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
  build: {
    modulePreload: { polyfill: false },
    // 入口与 index.html 同级，内联后相对动态导入仍指向 ./assets/。
    rollupOptions: { output: { entryFileNames: '[name]-[hash].js' } },
    outDir: 'dist',
    emptyOutDir: true,
  }
});
