'use strict';

require('./server.js');

const origin = 'https://xxopenxx.github.io';

async function check(name, url, options, expectedStatus) {
  const response = await fetch(url, options);
  const body = await response.text();
  if (response.status !== expectedStatus) {
    throw new Error(`${name}: expected ${expectedStatus}, got ${response.status}: ${body}`);
  }
  if (name !== 'denied' && response.headers.get('access-control-allow-origin') !== origin) {
    throw new Error(`${name}: missing CORS response header.`);
  }
  return { name, status: response.status, body: body.slice(0, 120) };
}

setTimeout(async () => {
  const results = [];
  try {
    results.push(
      await check('local', 'http://127.0.0.1:8787/health', { headers: { Origin: origin } }, 200)
    );
    results.push(
      await check('upstream', 'http://127.0.0.1:8787/api/health', { headers: { Origin: origin } }, 200)
    );
    results.push(
      await check(
        'preflight',
        'http://127.0.0.1:8787/api/rooms',
        {
          method: 'OPTIONS',
          headers: {
            Origin: origin,
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'Content-Type,X-User-Id,X-Member-Token'
          }
        },
        204
      )
    );
    results.push(
      await check(
        'denied',
        'http://127.0.0.1:8787/api/health',
        { headers: { Origin: 'https://evil.example' } },
        403
      )
    );
    console.log('PPS_PROXY_SMOKE_OK', JSON.stringify(results));
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}, 500);
