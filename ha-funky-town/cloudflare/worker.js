const PREFIX = '/funky-town';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Force le slash final afin que les chemins relatifs ./assets/... fonctionnent
    if (url.pathname === PREFIX) {
      return Response.redirect(`${url.origin}${PREFIX}/${url.search}`, 308);
    }

    if (!url.pathname.startsWith(`${PREFIX}/`)) {
      return fetch(request);
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', {
        status: 405,
        headers: { Allow: 'GET, HEAD' },
      });
    }

    const upstreamPath = url.pathname.startsWith(PREFIX)
      ? url.pathname.slice(PREFIX.length) || '/'
      : url.pathname;

    const pagesOrigin = (env?.PAGES_ORIGIN || 'ha-funky-town.pages.dev').replace(/^https?:\/\//, '');
    const targetUrl = `https://${pagesOrigin}${upstreamPath}${url.search}`;

    const forwardHeaders = new Headers();
    for (const h of ['accept', 'accept-encoding', 'accept-language', 'if-none-match', 'if-modified-since']) {
      const val = request.headers.get(h);
      if (val) forwardHeaders.set(h, val);
    }

    const upstreamResp = await fetch(targetUrl, {
      method: request.method,
      headers: forwardHeaders,
      redirect: 'follow',
    });

    const outHeaders = new Headers(upstreamResp.headers);
    const contentType = outHeaders.get('Content-Type') || '';
    if (upstreamPath.startsWith('/assets/') && upstreamResp.ok) {
      outHeaders.set('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (contentType.includes('text/html')) {
      outHeaders.set('Cache-Control', 'no-cache');
    }

    return new Response(upstreamResp.body, {
      status: upstreamResp.status,
      statusText: upstreamResp.statusText,
      headers: outHeaders,
    });
  },
};
