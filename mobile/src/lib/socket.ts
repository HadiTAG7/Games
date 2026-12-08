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
