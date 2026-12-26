import { cardResponse } from '../src/card.js';

// EdgeOne 构建时会去掉静态路由名中的点，动态路由可保留 /card.svg。
export function onRequest({ request }) {
    return cardResponse(new URL(request.url), request.method) ?? new Response(null, { status: 404 });
}
