import { useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { SecurityAlert, SecurityEvent } from '../types';

interface SocketState {
  connected: boolean;
  lastEvent: SecurityEvent | null;
  lastAlert: SecurityAlert | null;
  bankingTick: number;
}

export function useSocketEvents(loggedInCustomerId?: number): SocketState {
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<SecurityEvent | null>(null);
  const [lastAlert, setLastAlert] = useState<SecurityAlert | null>(null);
  const [bankingTick, setBankingTick] = useState(0);

  useEffect(() => {
    const socket: Socket = io('/', {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 1500,
    });

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));

    socket.on('security:event', (evt: SecurityEvent) => {
      setLastEvent(evt);
    });

    socket.on('security:alert', (alert: SecurityAlert) => {
      setLastAlert(alert);
    });

    socket.on('banking:update', (payload: { customerId?: number }) => {
      if (!loggedInCustomerId || payload.customerId === loggedInCustomerId) {
        setBankingTick((t) => t + 1);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [loggedInCustomerId]);

  return { connected, lastEvent, lastAlert, bankingTick };
}
