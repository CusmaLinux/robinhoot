import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import type { ServerOptions } from 'socket.io';
import { GATEWAY_OPTIONS } from '@nestjs/websockets/constants';
import { LobbyGateway } from './room/infrastructure/adapters/in/lobby.gateway';
import { corsOptions } from './cors.config';

describe('Socket.IO browser CORS', () => {
  const original = process.env.CORS_ORIGIN;
  afterEach(() => {
    if (original === undefined) delete process.env.CORS_ORIGIN;
    else process.env.CORS_ORIGIN = original;
  });

  it.each([
    [undefined, 'http://localhost:5173', true],
    [
      'https://ui.example.com, http://localhost:5173',
      'http://localhost:5173',
      true,
    ],
    ['https://ui.example.com', 'http://localhost:5173', false],
  ])(
    'applies the configured policy to a real polling handshake',
    async (configured, origin, allowed) => {
      if (configured === undefined) delete process.env.CORS_ORIGIN;
      else process.env.CORS_ORIGIN = configured;
      const http = createServer();
      const options =
        configured === undefined
          ? (Reflect.getMetadata(
              GATEWAY_OPTIONS,
              LobbyGateway,
            ) as Partial<ServerOptions>)
          : { cors: corsOptions() };
      const io = new Server(http, options);
      await new Promise<void>((resolve) =>
        http.listen(0, '127.0.0.1', resolve),
      );
      try {
        const port = (http.address() as AddressInfo).port;
        const response = await fetch(
          `http://127.0.0.1:${port}/socket.io/?EIO=4&transport=polling`,
          { headers: { Origin: origin } },
        );
        expect(response.status).toBe(200);
        expect(response.headers.get('access-control-allow-origin')).toBe(
          allowed ? origin : null,
        );
        if (allowed)
          expect(response.headers.get('access-control-allow-credentials')).toBe(
            'true',
          );
        expect(await response.text()).toMatch(/^0\{/);
      } finally {
        await io.close();
      }
    },
  );
});
