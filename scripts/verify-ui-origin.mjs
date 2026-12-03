import { request as httpsRequest } from 'node:https';
import { writeFile } from 'node:fs/promises';

// Read-only transport diagnostics. Does not send credentials or create game data.
const api = new URL(
  process.env.API_ORIGIN ?? 'https://robinhootatsha256.onrender.com',
);
const ui = process.env.UI_ORIGIN ?? 'https://robinhoot-ui.pages.dev';
if (
  api.protocol !== 'https:' ||
  api.origin !== api.href.slice(0, -1) ||
  api.username ||
  api.password
)
  throw new Error('API_ORIGIN must be an exact HTTPS origin');
if (new URL(ui).origin !== ui || ui.includes('*'))
  throw new Error('UI_ORIGIN must be exact');

function upgrade(origin) {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      new URL('/socket.io/?EIO=4&transport=websocket', api),
      {
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
          ...(origin === undefined ? {} : { Origin: origin }),
        },
      },
    );
    req.setTimeout(15000, () => req.destroy(new Error('Upgrade timeout')));
    req.on('upgrade', (response, socket) => {
      socket.destroy();
      resolve(response.statusCode);
    });
    req.on('response', (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    req.on('error', reject);
    req.end();
  });
}

const result = {
  checkedAt: new Date().toISOString(),
  apiOrigin: api.origin,
  uiOrigin: ui,
  scope:
    'Node HTTP requests with explicit Origin and raw HTTPS upgrades; not browser or authenticated Socket.IO evidence',
  readiness: null,
  origins: [],
};
const ready = await fetch(new URL('/health/ready', api), {
  redirect: 'error',
  signal: AbortSignal.timeout(30000),
});
const health = await ready.json();
result.readiness = {
  status: ready.status,
  cacheControl: ready.headers.get('cache-control'),
  revision: health.revision ?? null,
};
for (const origin of [ui, 'https://example.invalid', undefined]) {
  const headers = origin === undefined ? {} : { Origin: origin };
  const samples = {};
  for (const [name, path, method, extra] of [
    ['http', '/health/ready', 'GET', {}],
    [
      'preflight',
      '/auth/login',
      'OPTIONS',
      {
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,authorization',
      },
    ],
    ['polling', '/socket.io/?EIO=4&transport=polling', 'GET', {}],
  ]) {
    const response = await fetch(new URL(path, api), {
      method,
      headers: { ...headers, ...extra },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    // Consume without retaining bodies (Engine.IO session IDs are private).
    await response.arrayBuffer();
    samples[name] = {
      status: response.status,
      allowOrigin: response.headers.get('access-control-allow-origin'),
      allowCredentials: response.headers.get(
        'access-control-allow-credentials',
      ),
    };
  }
  samples.websocketStatus = await upgrade(origin);
  result.origins.push({ origin: origin ?? '(absent)', ...samples });
}
const [allowed, denied, absent] = result.origins;
result.transportPolicyPass =
  result.readiness.status === 200 &&
  [allowed.http, allowed.preflight, allowed.polling].every(
    (r) => r.allowOrigin === ui && r.allowCredentials === 'true',
  ) &&
  allowed.preflight.status === 204 &&
  allowed.polling.status === 200 &&
  allowed.websocketStatus === 101 &&
  [denied.http, denied.preflight, denied.polling].every(
    (r) => r.allowOrigin === null,
  ) &&
  denied.polling.status === 403 &&
  denied.websocketStatus === 400 &&
  absent.polling.status === 200 &&
  absent.websocketStatus === 101;
const output = JSON.stringify(result, null, 2) + '\n';
if (process.argv[2]) await writeFile(process.argv[2], output, { flag: 'wx' });
else process.stdout.write(output);
if (!result.transportPolicyPass) process.exitCode = 1;
