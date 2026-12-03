import {
  io,
  type ManagerOptions,
  type Socket,
  type SocketOptions,
} from 'socket.io-client';

/** Retain every client for cleanup, including clients rejected at handshake. */
export async function connectSocket(
  url: string,
  clients: Socket[],
  options: Partial<ManagerOptions & SocketOptions>,
): Promise<Socket> {
  const client = io(url, { forceNew: true, reconnection: false, ...options });
  clients.push(client);
  await new Promise<void>((resolve, reject) => {
    client.once('connect', resolve);
    client.once('connect_error', reject);
  });
  return client;
}
