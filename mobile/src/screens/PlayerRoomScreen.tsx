import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { MajlisControls, RoomText as Text, useMajlis } from '../components/Majlis';
import { Socket } from 'socket.io-client';
import { Ionicons } from '@expo/vector-icons';
import { RoomHeader } from '../components/RoomHeader';
import { RoomCardColor, Banner, Button, Card, NightCrownModal, Pill } from '../components/UI';
import { GAME_BY_ID } from '../config';
import { COLORS, FONTS, themeForGame } from '../theme';
import { resumeRoom } from '../lib/resumeRoom';
import { createRoomSocket, emitAck, stayInSync, syncClock } from '../lib/socket';
import { getLastPlayerName, getPlayerSession, savePlayerSession, setLastPlayerName } from '../lib/storage';
import { fetchRoomGroupNames } from '../lib/api';
import { toLatinDigits } from '../lib/format';
import { haptics } from '../lib/haptics';
import { PlayerSession } from '../types';
import { GamePickCard, useGamePickResult } from '../components/GamePickCard';

import { Top10Player } from '../games/player/Top10Player';
import { HerdPlayer } from '../games/player/HerdPlayer';
import { OutsiderPlayer } from '../games/player/OutsiderPlayer';
import { ScamPlayer } from '../games/player/ScamPlayer';
import { MafiaPlayer } from '../games/player/MafiaPlayer';
import { TruthPlayer } from '../games/player/TruthPlayer';
import { WhoPlayer } from '../games/player/WhoPlayer';
import { LettersPlayer } from '../games/player/LettersPlayer';
import { FeudPlayer } from '../games/player/FeudPlayer';
import { SeenPlayer } from '../games/player/SeenPlayer';
import { TimePlayer } from '../games/player/TimePlayer';
import { FakerPlayer } from '../games/player/FakerPlayer';
import { MysteryPlayer } from '../games/player/MysteryPlayer';
import { ScalePlayer } from '../games/player/ScalePlayer';

import { FazaaPlayer } from '../games/player/FazaaPlayer';
import { DallalPlayer } from '../games/player/DallalPlayer';
import { AuctionPlayer } from '../games/player/AuctionPlayer';

const PLAYER_COMPONENTS: Record<string, React.ComponentType<any>> = {
  fazaa: FazaaPlayer,
  dallal: DallalPlayer,
  auction: AuctionPlayer,
  scale: ScalePlayer,
  mystery: MysteryPlayer,
  faker: FakerPlayer,
  top10: Top10Player,
  herd: HerdPlayer,
  outsider: OutsiderPlayer,
  scam: ScamPlayer,
  mafia: MafiaPlayer,
  truth: TruthPlayer,
  who: WhoPlayer,
  letters: LettersPlayer,
  feud: FeudPlayer,
  seen: SeenPlayer,
  time: TimePlayer,
};

export function PlayerRoomScreen({
  initialCode,
  serverUrl,
  onExit,
  toast,
}: {
  initialCode: string;
  serverUrl: string;
  onExit: () => void;
  toast: (msg: string, kind?: 'error' | 'ok') => void;
}) {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState('جاري الاتصال…');
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState('');
  const [groupNames, setGroupNames] = useState<string[]>([]);
  const [session, setSession] = useState<PlayerSession | null>(null);
  const sessionRef = useRef<PlayerSession | null>(null);
  const [state, setState] = useState<any>(null);
  useGamePickResult(state, toast);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);

  const emit = (event: string, payload?: Record<string, any>) => emitAck(socketRef.current, event, payload);

  const attempt = useRef(0);
  const joinRoom = async (roomCode: string, playerName: string, saved?: PlayerSession | null) => {
    const socket = socketRef.current;
    if (!socket?.connected) return;
    const connection = socket.id;
    const token = ++attempt.current;
    const current = () => attempt.current === token && socketRef.current === socket && socket.id === connection;
    setJoining(true);
    setError('');
    if (saved) {
      setConnected(false);
      setStatus('نرجعك للغرفة…');
    }
    const res = saved
      ? await resumeRoom(socket, 'player:join', { code: roomCode, playerId: saved.playerId, resumeToken: saved.resumeToken }, current)
      : await socket.emitWithAck('player:join', { code: roomCode, name: playerName }).catch(() => null);
    if (!res || !socket.connected || !current()) return;
    setJoining(false);
    setConnected(true);
    if (!res.ok) {
      setSession(null);
      sessionRef.current = null;
      setState(null);
      setError(res.error || 'ما قدرنا ندخل الغرفة');
      haptics.error();
      if (res.sessionExpired) await savePlayerSession(null, roomCode);
      return;
    }
    const nextSession: PlayerSession = {
      code: res.code,
      playerId: res.playerId,
      resumeToken: res.resumeToken,
      name: res.name,
    };
    setSession(nextSession);
    sessionRef.current = nextSession;
    await savePlayerSession(nextSession);
    await setLastPlayerName(res.name);
    haptics.success();
  };

  useEffect(() => {
    getLastPlayerName().then((n) => {
      if (n) setName((prev) => prev || n);
    });
  }, []);

  useEffect(() => {
    if (/^\d{4}$/.test(code)) {
      fetchRoomGroupNames(serverUrl, code).then(setGroupNames);
    } else {
      setGroupNames([]);
    }
  }, [code, serverUrl]);

  useEffect(() => {
    const socket = createRoomSocket(serverUrl);
    socketRef.current = socket;

    socket.on('connect', async () => {
      const connection = socket.id;
      const targetCode = sessionRef.current?.code || initialCode;
      const saved = sessionRef.current || (/^\d{4}$/.test(targetCode) ? await getPlayerSession(targetCode) : null);
      if (!socket.connected || socket.id !== connection) return;
      if (saved) {
        setName(saved.name);
        await joinRoom(targetCode, saved.name, saved);
      } else {
        setJoining(false);
        setConnected(true);
      }
    });

    const offline = () => {
      setConnected(false);
      setStatus('انقطع الاتصال، بنحاول نرجعك للغرفة…');
    };
    socket.on('disconnect', offline);
    socket.on('connect_error', offline);

    let rev: number | undefined;
    socket.on('player:state', (next: any) => {
      syncClock(next.serverTime);
      rev = next.rev;
      setState(next);
    });
    const stopSync = stayInSync(socket, { rev: () => rev, inRoom: () => Boolean(sessionRef.current && rev !== undefined) });

    socket.on('player:kicked', async () => {
      haptics.error();
      attempt.current++;
      setJoining(false);
      setConnected(true);
      const kickedCode = sessionRef.current?.code || initialCode;
      sessionRef.current = null;
      setSession(null);
      setState(null);
      setError('المضيف طلعك من الغرفة');
      await savePlayerSession(null, kickedCode);
    });

    socket.on('player:left', async ({ code: leftCode }: { code: string }) => {
      await savePlayerSession(null, leftCode);
      onExit();
    });

    return () => {
      stopSync();
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [serverUrl]);

  const leaveRoom = () => {
    Alert.alert('مغادرة الغرفة', 'تغادر الغرفة وترجع للرئيسية؟', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'مغادرة',
        style: 'destructive',
        onPress: async () => {
          const res = await emit('player:leave', {});
          if (!res.ok) onExit();
        },
      },
    ]);
  };

  const theme = themeForGame(state?.gameType);
  const { contrast } = useMajlis();
  const meta = state?.gameType ? GAME_BY_ID[state.gameType] : null;
  const GameComponent = state?.gameType ? PLAYER_COMPONENTS[state.gameType] : null;

  return (
    <View style={[styles.root, { backgroundColor: contrast ? '#090a0e' : theme.bg }]}>
      <RoomHeader game={meta} serverUrl={serverUrl} code={session?.code} label={session ? 'لاعب' : 'دخول الغرفة'}>
        <Button
          size="sm"
          variant="ghost"
          icon={session ? 'log-out-outline' : 'arrow-forward'}
          title={session && connected ? 'خروج' : 'رجوع'}
          onPress={session && connected ? leaveRoom : onExit}
        />
        {session && state?.me && (
          <Pill text={state.me.name + (typeof state.me.score === 'number' ? ' · ' + state.me.score : '')} />
        )}
      </RoomHeader>

      {!connected && <Banner icon="sync-outline" text={status} />}

      <RoomCardColor.Provider value={theme.card}>
        <ScrollView pointerEvents={connected ? 'auto' : 'none'} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <MajlisControls />
          {!session || !state ? (
            <Card style={styles.joinCard}>
              <Text style={styles.h1}>ادخل مع الشلة</Text>
              {error ? <Banner kind="bad" text={error} /> : null}
              <Text style={styles.label}>رقم الغرفة</Text>
              <TextInput
                style={[styles.input, styles.code]}
                accessibilityLabel="رقم الغرفة"
                value={code}
                onChangeText={(v) => setCode(toLatinDigits(v).replace(/\D/g, '').slice(0, 4))}
                placeholder="1234"
                placeholderTextColor={COLORS.muted}
                keyboardType="number-pad"
                maxLength={4}
              />
              <Text style={styles.label}>اسمك</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="اكتب اسمك…"
                placeholderTextColor={COLORS.muted}
                maxLength={20}
                returnKeyType="go"
                onSubmitEditing={() => {
                  if (connected && !joining && code.length === 4 && name.trim()) joinRoom(code, name.trim());
                }}
              />
              {groupNames.length ? (
                <View style={{ gap: 6 }}>
                  <Text style={styles.label}>من الشلة؟ اضغط اسمك:</Text>
                  <View style={styles.namesWrap}>
                    {groupNames.map((n) => (
                      <Pressable key={n} onPress={() => setName(n)} style={styles.nameChip}>
                        <Text style={styles.nameChipText}>{n}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
              <Button
                title={joining ? 'جاري الدخول…' : 'ادخل'}
                variant="primary"
                size="lg"
                disabled={joining || code.length !== 4 || !name.trim() || !connected}
                onPress={() => joinRoom(code, name.trim())}
              />
            </Card>
          ) : state.gamePick ? (
            <GamePickCard poll={state.gamePick} send={async (event, payload) => {
              const result = await emit(event, payload);
              if (!result.ok && result.error) toast(result.error);
              return result;
            }} />
          ) : GameComponent ? (
            <GameComponent
              state={state}
              emit={emit}
              socket={socketRef.current}
              serverUrl={serverUrl}
              toast={toast}
            />
          ) : (
            <Banner kind="info" text={`اللعبة الحالية (${state.gameType}) جاري تحميلها…`} />
          )}
        </ScrollView>
      </RoomCardColor.Provider>

      <NightCrownModal night={state?.night} meId={session?.playerId} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { width: '100%', alignSelf: 'center', maxWidth: 660, padding: 14, paddingBottom: 42 },
  joinCard: { gap: 14, borderRadius: 24, backgroundColor: '#211a3b' },
  code: { fontSize: 26, letterSpacing: 6, textAlign: 'center', writingDirection: 'ltr' },
  h1: { fontFamily: FONTS.extraBold, fontSize: 24, color: COLORS.text, textAlign: 'center' },
  label: { fontFamily: FONTS.bold, fontSize: 14, color: COLORS.muted },
  input: {
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#fff',
    fontFamily: FONTS.bold,
    fontSize: 18,
    textAlign: 'right',
  },
  namesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  nameChip: {
    backgroundColor: 'rgba(255,210,63,0.16)',
    borderWidth: 1,
    borderColor: COLORS.accent,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  nameChipText: { fontFamily: FONTS.bold, fontSize: 13, color: COLORS.accent },
});
