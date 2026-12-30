这是一个简单美观的 VPS 剩余价值计算器，支持多种货币、自定义汇率，并可以生成精美的分享图片。

![demo](./demo1.webp)

![demo](./demo2.webp)

✨ **特性**：
- 💰 支持多币种自动汇率转换 (USD, EUR, GBP, JPY 等)
- 📅 自动计算剩余天数和金额
- 点击「重置」清除输入历史和报价，恢复默认币种、年付周期及日期，保留主题、汇率缓存和手动刷新次数记录。
- 🎨 支持深色/浅色模式切换
- 🖼️ **生成交易卡片**，可下载 WebP 或复制 SVG 链接和 Markdown 图片代码
- 📱 适配移动端和 PC 端

## 🖼️ 分享计算结果

点击「生成图片」预览交易卡片，再根据发布方式选择操作。

| 按钮 | 用法 |
| --- | --- |
| 复制 MD 格式 | 将 Markdown 图片代码直接粘贴到支持 SVG 外链的论坛或文章中。 |
| 复制 SVG 链接 | 复制成功后，点击「已复制 ✓」右侧的「打开」，可在新窗口查看原图。 |
| 下载 WebP | 保存静态图片。论坛不支持 SVG 外链时，可直接上传这张图片。 |

下面是 Markdown 示例。实际分享时，请从公网可访问的计算器页面复制，链接会自动使用当前站点的域名。

```md
![🐔 VPS 剩余价值](https://example.com/card.svg?r=55&c=USD&t=365&s=2026-12-25&e=2027-12-25&fx=6.6887&v=3)
```

**链接中的金额、日期和汇率等参数公开可见。** 卡片按这些固定参数计算，结果不会随时间或实时汇率变化。更新报价时，请重新生成图片并替换原链接。

## 🚀 部署

1Panel / Node.js、EdgeOne Pages 和 Cloudflare Workers 均支持 `/card.svg`。成功生成的 SVG 允许缓存一年，链接中的 `v=3` 仅用于区分分享图模板版本。配置反向代理或 CDN 时，请保留全部查询参数，并将它们计入缓存键。

### 1Panel / Node.js

- **使用源码时**，在项目根目录运行 `npm ci --include=dev` 安装构建依赖，再运行 `npm start` 自动构建并启动服务。使用 1Panel 时，可开启「安装 node_modules」并选择启动命令 `start`，确保安装时包含开发依赖。
- **使用预构建包时**，保留 `dist/`、`package.json`、`server.js`、`src/card.js` 和 `src/cycles.js`，在项目根目录运行 `node server.js` 即可，无需安装依赖。

服务默认监听 `0.0.0.0:4173`。在 1Panel 中，容器端口填 `4173`，主机端口可自选，例如 `14173`。如设置了环境变量 `PORT`，容器端口需与其一致。

### EdgeOne Pages

从项目根目录导入 Git 仓库，保留 `edge-functions/` 和 `edgeone.json`。构建命令为 `npm run build`，静态输出目录为 `dist`。边缘函数处理 `/card.svg`。

### 纯静态托管

执行 `npm run build` 并上传 `dist/` 内容，可使用计算、图片预览和 WebP 下载。SVG 外链和 Markdown 图片需要同域名下的 `/card.svg` 服务。

### Cloudflare Workers

在已安装依赖的项目根目录运行以下命令，按 `wrangler.toml` 部署静态资源和 SVG 接口。

```bash
npm run build
npx wrangler deploy
```

#### 一键 Cloudflare 部署

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/verkyer/vps-jsq)

## 🛠️ 开发与构建

本项目使用 Vite + Tailwind CSS 构建。

```bash
npm ci --include=dev  # 安装依赖
npm run dev           # 本地开发，默认端口 5173
npm run build         # 构建到 dist/
npm run preview       # 本地预览构建结果
```

开发和预览模式均支持 `/card.svg`。使用 Node.js 部署到生产环境时，按上方的 [1Panel / Node.js](#1panel--nodejs) 说明启动服务。

---

## 📝 许可证
Apache-2.0 License
