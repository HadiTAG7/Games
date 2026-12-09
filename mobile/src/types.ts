export interface PlayerSession {
  code: string;
  playerId: string;
  resumeToken: string;
  name: string;
}

export interface HostSession {
  code: string;
  hostToken: string;
  remote?: boolean;
}

export interface HostJoinInfo {
  isRemote?: boolean;
  code: string;
  hostToken: string;
  joinUrl: string;
  remoteUrl: string;
}

export interface StandingRow {
  id: string;
  name: string;
  score: number;
  rank: number;
  gained?: number;
}

export interface NightState {
  crowned: boolean;
  standings: Array<{
    id: string;
    name: string;
    points: number;
    wins: number;
    rank: number;
  }>;
}

export interface AccountInfo {
  id: number;
  username: string;
  createdAt?: string;
}

export interface RoomActionResult {
  ok: boolean;
  error?: string;
  [key: string]: any;
}

export type EmitFn = (event: string, payload?: Record<string, any>) => Promise<RoomActionResult>;
