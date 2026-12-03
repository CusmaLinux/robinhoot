import 'reflect-metadata';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server, type ServerOptions } from 'socket.io';
import { request } from 'node:http';
import { GATEWAY_OPTIONS } from '@nestjs/websockets/constants';
import { LobbyGateway } from './room/infrastructure/adapters/in/lobby.gateway';

// Exercise the actual gateway registration, not a separately configured server.
describe('Live origin admission', () => {
  it('rejects a disallowed polling handshake before a session is created', async () => {
    const http = createServer();
    const io = new Server(
      http,
      Reflect.getMetadata(
        GATEWAY_OPTIONS,
        LobbyGateway,
      ) as Partial<ServerOptions>,
    );
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    try {
      const port = (http.address() as AddressInfo).port;
      const response = await fetch(
        `http://127.0.0.1:${port}/socket.io/?EIO=4&transport=polling`,
        { headers: { Origin: 'https://example.invalid' } },
      );
      expect(response.status).toBe(403);
      expect(response.headers.get('access-control-allow-origin')).toBeNull();
      expect(await response.json()).toEqual({
        code: 4,
        message: 'Origin not allowed',
      });
    } finally {
      await io.close();
    }
  });
  it.each([
    'http://localhost:5173',
    'https://example.invalid',
    'null',
    undefined,
  ])('enforces direct WebSocket admission for %s', async (origin) => {
    const http = createServer();
    const io = new Server(
      http,
      Reflect.getMetadata(
        GATEWAY_OPTIONS,
        LobbyGateway,
      ) as Partial<ServerOptions>,
    );
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    try {
      const port = (http.address() as AddressInfo).port;
      const status = await new Promise<number>((resolve, reject) => {
        const req = request(
          `http://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`,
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
        req.setTimeout(2000, () => req.destroy(new Error('Handshake timeout')));
        req.on('upgrade', (res, socket) => {
          socket.destroy();
          resolve(res.statusCode!);
        });
        req.on('response', (res) => {
          res.resume();
          resolve(res.statusCode!);
        });
        req.on('error', reject);
        req.end();
      });
      expect(status).toBe(
        origin === undefined || origin === 'http://localhost:5173' ? 101 : 400,
      );
    } finally {
      await io.close();
    }
  });
});
