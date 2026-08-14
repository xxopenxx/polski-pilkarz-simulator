'use strict';

const http = require('node:http');

const PORT = Number(process.env.PORT || 8787);
const UPSTREAM_ORIGIN = String(
  process.env.UPSTREAM_ORIGIN || 'https://pps-fan-coop-production.up.railway.app'
).replace(/\/$/, '');
const BODY_LIMIT = 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 75_000;
const ALLOWED_ORIGINS = new Set(
  String(
    process.env.ALLOWED_ORIGINS ||
      'https://xxopenxx.github.io,https://pps-mod.vercel.app,http://localhost:4173,http://127.0.0.1:4173'
  )
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
);

const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const FORWARDED_REQUEST_HEADERS = new Set([
  'accept',
  'accept-language',
  'content-type',
  'if-none-match',
  'x-user-id',
  'x-member-token'
]);
const FORWARDED_RESPONSE_HEADERS = new Set([
  'cache-control',
  'content-language',
  'content-type',
  'etag',
  'last-modified'
]);

function setCorsHeaders(res, origin) {
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return false;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Accept, Content-Type, If-None-Match, X-User-Id, X-Member-Token'
  );
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('Vary', 'Origin');
  return true;
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', String(body.length));
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        const error = new Error('Request body is too large.');
        error.statusCode = 413;
        reject(error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(chunks.length ? Buffer.concat(chunks) : undefined));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const origin = String(req.headers.origin || '');
  const corsAllowed = setCorsHeaders(res, origin);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-PPS-Proxy', '1');

  if (origin && !corsAllowed) {
    sendJson(res, 403, { ok: false, error: 'Origin is not allowed.' });
    return;
  }

  if (!ALLOWED_METHODS.has(req.method || 'GET')) {
    res.setHeader('Allow', Array.from(ALLOWED_METHODS).join(', '));
    sendJson(res, 405, { ok: false, error: 'Method is not allowed.' });
    return;
  }

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const incomingUrl = new URL(req.url || '/', 'http://proxy.local');
  if (incomingUrl.pathname === '/health') {
    sendJson(res, 200, { ok: true, service: 'pps-coop-cors-proxy' });
    return;
  }
  if (!(incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/'))) {
    sendJson(res, 404, { ok: false, error: 'Only PPS API routes are available.' });
    return;
  }

  const upstreamHeaders = {};
  for (const [name, value] of Object.entries(req.headers)) {
    if (FORWARDED_REQUEST_HEADERS.has(name) && typeof value === 'string') {
      upstreamHeaders[name] = value;
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const body = ['GET', 'HEAD'].includes(req.method || 'GET') ? undefined : await readBody(req);
    const upstream = await fetch(`${UPSTREAM_ORIGIN}${incomingUrl.pathname}${incomingUrl.search}`, {
      method: req.method,
      headers: upstreamHeaders,
      body,
      redirect: 'manual',
      signal: controller.signal
    });

    res.statusCode = upstream.status;
    for (const [name, value] of upstream.headers.entries()) {
      if (FORWARDED_RESPONSE_HEADERS.has(name)) res.setHeader(name, value);
    }
    const responseBody = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Length', String(responseBody.length));
    res.end(responseBody);
  } catch (error) {
    const status = Number(error && error.statusCode) || (error && error.name === 'AbortError' ? 504 : 502);
    if (!res.headersSent) {
      sendJson(res, status, {
        ok: false,
        error: status === 504 ? 'Upstream request timed out.' : 'Upstream request failed.'
      });
    } else {
      res.end();
    }
  } finally {
    clearTimeout(timeout);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`PPS co-op proxy listening on port ${PORT}`);
});

