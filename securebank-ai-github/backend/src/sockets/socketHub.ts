import { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env.js';

let ioInstance: SocketIOServer | null = null;

export function initSocketHub(httpServer: HttpServer): SocketIOServer {
  ioInstance = new SocketIOServer(httpServer, {
    cors: {
      origin: [env.frontendOrigin, 'http://127.0.0.1:5173'],
      credentials: true,
    },
  });

  ioInstance.on('connection', (socket) => {
    socket.emit('soc:connected', {
      status: 'LIVE',
      engine: 'SecureBank AI SQLi Prevention Engine v1.0',
      timestamp: new Date().toISOString(),
    });
  });

  return ioInstance;
}

export function getSocketIo(): SocketIOServer | null {
  return ioInstance;
}

export function emitSecurityEvent(event: unknown): void {
  if (!ioInstance) return;
  ioInstance.emit('security:event', event);
}

export function emitSecurityAlert(alert: unknown): void {
  if (!ioInstance) return;
  ioInstance.emit('security:alert', alert);
}

export function emitBankingUpdate(customerId: number, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.emit('banking:update', { customerId, ...((payload as object) || {}) });
}
