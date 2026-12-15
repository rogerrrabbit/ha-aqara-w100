import { loadServerConfig, publicServerConfig } from './config.mjs';

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  return JSON.parse(text);
}

function resolveTarget(req, serverCfg) {
  const hdrUrl = req.headers['x-ha-url'];
  const hdrToken = req.headers['x-ha-token'];
  const url = (typeof hdrUrl === 'string' && hdrUrl.trim() ? hdrUrl.trim() : serverCfg.url || '').replace(/\/+$/, '');
  const token = typeof hdrToken === 'string' && hdrToken.trim() ? hdrToken.trim() : serverCfg.token || '';
  return { url, token };
}

async function forwardToHa(res, { url, token, path, method = 'GET', body = null }) {
  if (!url || !token) {
    return sendJson(res, 400, {
      error: 'Home Assistant non configuré (URL ou jeton manquant).',
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    const init = { method, headers, signal: controller.signal };
    if (body !== null) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const resp = await fetch(`${url}${path}`, init);
    if (resp.status === 401 || resp.status === 403) {
      return sendJson(res, resp.status, {
        error: `Jeton refusé par Home Assistant (${resp.status})`,
      });
    }
    const text = await resp.text();
    if (!resp.ok) {
      return sendJson(res, resp.status, {
        error: `Home Assistant a répondu HTTP ${resp.status}`,
        detail: text.slice(0, 300),
      });
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(text || '[]');
  } catch (err) {
    const msg = err?.name === 'AbortError'
      ? 'Délai dépassé lors de la connexion à Home Assistant (15 s)'
      : `Home Assistant injoignable : ${err?.message || err}`;
    return sendJson(res, 502, { error: msg });
  } finally {
    clearTimeout(timeout);
  }
}

export function createHaMiddleware(options = {}) {
  return async function haProxyMiddleware(req, res, next) {
    const rawUrl = req.url || '/';
    if (!rawUrl.startsWith('/api/')) {
      return typeof next === 'function' ? next() : undefined;
    }

    const parsedUrl = new URL(rawUrl, 'http://localhost');
    const pathname = parsedUrl.pathname;
    const serverCfg = loadServerConfig(options);

    if ((pathname === '/api/funky-config' || pathname === '/api/config') && req.method === 'GET') {
      return sendJson(res, 200, {
        proxy: true,
        ...publicServerConfig(serverCfg),
      });
    }

    const target = resolveTarget(req, serverCfg);

    if (pathname === '/api/ha/states' && req.method === 'GET') {
      return forwardToHa(res, {
        ...target,
        path: '/api/states',
      });
    }

    if (pathname === '/api/ha/history' && req.method === 'GET') {
      const start = parsedUrl.searchParams.get('start') || '';
      const ids = parsedUrl.searchParams.get('ids') || '';
      if (!start || !ids) {
        return sendJson(res, 400, { error: 'Paramètres start et ids requis.' });
      }
      const qs = new URLSearchParams({
        filter_entity_id: ids,
        minimal_response: 'true',
        no_attributes: 'true',
      });
      return forwardToHa(res, {
        ...target,
        path: `/api/history/period/${encodeURIComponent(start)}?${qs.toString()}`,
      });
    }

    if (pathname === '/api/ha/statistics' && req.method === 'POST') {
      try {
        const body = await readBody(req);
        return forwardToHa(res, {
          ...target,
          method: 'POST',
          path: '/api/services/recorder/get_statistics?return_response',
          body,
        });
      } catch (err) {
        return sendJson(res, 400, { error: `Corps JSON invalide : ${err.message}` });
      }
    }

    const serviceMatch = pathname.match(/^\/api\/ha\/service\/([^/]+)\/([^/]+)$/);
    if (serviceMatch && req.method === 'POST') {
      const domain = decodeURIComponent(serviceMatch[1]);
      const service = decodeURIComponent(serviceMatch[2]);
      try {
        const body = await readBody(req);
        return forwardToHa(res, {
          ...target,
          method: 'POST',
          path: `/api/services/${encodeURIComponent(domain)}/${encodeURIComponent(service)}`,
          body,
        });
      } catch (err) {
        return sendJson(res, 400, { error: `Corps JSON invalide : ${err.message}` });
      }
    }

    return sendJson(res, 404, { error: `Route API inconnue : ${pathname}` });
  };
}
