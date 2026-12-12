import type { Socket } from 'socket.io-client';
import type { RoomActionResult } from '../types';

export function resumeRoom(
  socket: Socket,
  event: 'host:resume' | 'player:join',
  credentials: Record<string, unknown>,
  current?: () => boolean,
): Promise<RoomActionResult | null>;
