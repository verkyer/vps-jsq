import { cardResponse } from './card.js';

export default {
  async fetch(request, env) {
    const card = cardResponse(new URL(request.url), request.method);
    if (card) return card;
    try {
      return await env.ASSETS.fetch(request);
    } catch (e) {
      return new Response("Not Found", { status: 404 });
    }
  },
};
