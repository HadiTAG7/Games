import { AppState } from 'react-native';
import { io, Socket } from 'socket.io-client';
import { RoomActionResult } from '../types';

let clockOffset = 0;

export function syncClock(serverTime?: number): void {
  if (serverTime) clockOffset = serverTime - Date.now();
}

export function serverNow(): number {
  return Date.now() + clockOffset;
}

export function secondsLeft(endsAt?: number | null): number {
  if (!endsAt) return 0;
  return Math.max(0, Math.ceil((endsAt - serverNow()) / 1000));
}

export function createRoomSocket(serverUrl: string): Socket {
  return io(serverUrl, {
    transports: ['websocket', 'polling'],
    withCredentials: true,
    autoConnect: true,
    reconnection: true,
    reconnectionDelay: 800,
    reconnectionDelayMax: 4000,
  });
}

/**
 * Keeps a room screen in step with the room (the site's stayInSync). A phone
 * that slept or lost its network can look connected while it hears nothing,
 * so every few seconds while the app is open, and at once when it comes back,
 * it asks the server whether it has the latest update («room:sync»): a missed
 * one is sent again; no answer means the connection is dead, so it reconnects
 * and the screen's connect handler takes it back into the room.
 * Returns a cleanup function.
 */
export function stayInSync(socket: Socket, { rev, inRoom }: { rev: () => number | undefined; inRoom: () => boolean }): () => void {
  let checking = false;
  let lastRejoin = 0;
  const reconnect = () => {
    socket.disconnect();
    socket.connect();
  };
  const check = async () => {
    if (checking || AppState.currentState !== 'active' || !socket.connected || !inRoom()) return;
    checking = true;
    try {
      const res = await socket.timeout(5000).emitWithAck('room:sync', { rev: rev() ?? null });
      if (res?.ok && res.joined === false && inRoom() && Date.now() - lastRejoin > 30000) {
        lastRejoin = Date.now();
        reconnect();
      }
    } catch {
      if (socket.connected) reconnect();
    } finally {
      checking = false;
    }
  };
  const timer = setInterval(check, 5000);
  const sub = AppState.addEventListener('change', (next) => {
    if (next === 'active') check();
  });
  return () => {
    clearInterval(timer);
    sub.remove();
  };
}

export function emitAck(
  socket: Socket | null,
  event: string,
  payload: Record<string, any> = {},
): Promise<RoomActionResult> {
  return new Promise((resolve) => {
    if (!socket || !socket.connected) {
      resolve({ ok: false, error: 'ما فيه اتصال بالسيرفر حالياً' });
      return;
    }
    const timer = setTimeout(() => {
      resolve({ ok: false, error: 'تأخر رد السيرفر، جرّب مرة ثانية' });
    }, 8000);
    socket.emit(event, payload, (res: RoomActionResult) => {
      clearTimeout(timer);
      resolve(res ?? { ok: true });
    });
  });
}
