import type { ServerOptions } from 'socket.io';

/** Shared HTTP and Socket.IO browser-origin policy. */
export function corsOptions() {
  if (process.env.NODE_ENV === 'production' && !process.env.CORS_ORIGIN)
    throw new Error('CORS_ORIGIN must configure the production UI origins');
  const origin =
    process.env.CORS_ORIGIN === undefined
      ? ['http://localhost:3000', 'http://localhost:5173']
      : process.env.CORS_ORIGIN.split(',').map((value) => value.trim());
  for (const value of origin) {
    try {
      const url = new URL(value);
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.origin !== value ||
        value.includes('*')
      )
        throw new Error();
    } catch {
      throw new Error(
        'CORS_ORIGIN must contain exact HTTP(S) origins without paths or wildcards',
      );
    }
  }
  return {
    origin,
    credentials: true,
  };
}

/** CORS alone does not protect WebSocket handshakes. */
export function liveOriginOptions(): Partial<ServerOptions> {
  const cors = corsOptions();
  return {
    cors,
    allowRequest: (request, callback) => {
      const origin = request.headers.origin;
      const allowed = origin === undefined || cors.origin.includes(origin);
      callback(allowed ? null : 'Origin not allowed', allowed);
    },
  };
}
