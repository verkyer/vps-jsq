import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { cardResponse } from './src/card.js';

const port = Number(process.env.PORT || 4173);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT 必须是 1 到 65535 之间的整数');
}

// 构建产物很小，启动时只加载首页和 Vite 生成的脚本、样式。
const dist = new URL('./dist/', import.meta.url);
const home = { body: readFileSync(new URL('index.html', dist)), type: 'text/html' };
const files = new Map([['/', home], ['/index.html', home]]);
for (const name of readdirSync(new URL('assets/', dist))) {
    if (!/\.(js|css)$/.test(name)) continue;
    files.set(`/assets/${name}`, {
        body: readFileSync(new URL(`assets/${name}`, dist)),
        type: name.endsWith('.js') ? 'text/javascript' : 'text/css',
    });
}

createServer(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    }
    let url;
    try {
        url = new URL(req.url, 'http://localhost');
    } catch {
        return res.writeHead(400).end();
    }

    const card = cardResponse(url, req.method);
    if (card) {
        res.writeHead(card.status, Object.fromEntries(card.headers));
        return res.end(await card.text());
    }

    const file = files.get(url.pathname);
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, {
        'Content-Type': `${file.type}; charset=utf-8`,
        'Content-Length': file.body.length,
        'Cache-Control': file === home ? 'no-cache' : 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? null : file.body);
}).listen(port, '0.0.0.0', () => {
    console.log(`VPS-JSQ 已启动，监听 0.0.0.0:${port}`);
});
