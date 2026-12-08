import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_SERVER_URL } from '../config';
import { HostSession, PlayerSession } from '../types';

const KEYS = {
  serverUrl: 'alshilla:serverUrl',
  haptics: 'alshilla:haptics',
  lastPlayerName: 'alshilla:lastPlayerName',
  hostSession: 'alshilla:hostSession',
  playerSession: (code: string) => `alshilla:player:${code}`,
};

export async function getServerUrl(): Promise<string> {
  try {
    const val = await AsyncStorage.getItem(KEYS.serverUrl);
    return val ? val.replace(/\/+$/, '') : DEFAULT_SERVER_URL;
  } catch {
    return DEFAULT_SERVER_URL;
  }
}

export async function setServerUrl(url: string): Promise<string> {
  const clean = (url.trim() || DEFAULT_SERVER_URL).replace(/\/+$/, '');
  await AsyncStorage.setItem(KEYS.serverUrl, clean);
  return clean;
}

export async function getHapticsEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(KEYS.haptics);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export async function setHapticsEnabled(on: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS.haptics, String(on));
}

export async function getLastPlayerName(): Promise<string> {
  try {
    return (await AsyncStorage.getItem(KEYS.lastPlayerName)) ?? '';
  } catch {
    return '';
  }
}

export async function setLastPlayerName(name: string): Promise<void> {
  if (name.trim()) await AsyncStorage.setItem(KEYS.lastPlayerName, name.trim());
}

export async function getPlayerSession(code: string): Promise<PlayerSession | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.playerSession(code));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function savePlayerSession(session: PlayerSession | null, code?: string): Promise<void> {
  const target = session?.code ?? code;
  if (!target) return;
  if (!session) await AsyncStorage.removeItem(KEYS.playerSession(target));
  else await AsyncStorage.setItem(KEYS.playerSession(target), JSON.stringify(session));
}

export async function getHostSession(): Promise<HostSession | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.hostSession);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function saveHostSession(session: HostSession | null): Promise<void> {
  if (!session) await AsyncStorage.removeItem(KEYS.hostSession);
  else await AsyncStorage.setItem(KEYS.hostSession, JSON.stringify(session));
}
