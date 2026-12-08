import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Socket } from 'socket.io-client';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, NightCrownModal, Pill } from '../components/UI';
import { GAME_BY_ID } from '../config';
import { COLORS, FONTS, themeForGame } from '../theme';
import { createRoomSocket, emitAck, syncClock } from '../lib/socket';
import { getLastPlayerName, getPlayerSession, savePlayerSession, setLastPlayerName } from '../lib/storage';
import { fetchRoomGroupNames } from '../lib/api';
import { toLatinDigits } from '../lib/format';
import { haptics } from '../lib/haptics';
import { PlayerSession } from '../types';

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

const PLAYER_COMPONENTS: Record<string, React.ComponentType<any>> = {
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
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState('');
  const [groupNames, setGroupNames] = useState<string[]>([]);
  const [session, setSession] = useState<PlayerSession | null>(null);
  const [state, setState] = useState<any>(null);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);

  const emit = (event: string, payload?: Record<string, any>) => emitAck(socketRef.current, event, payload);

  const joinRoom = async (roomCode: string, playerName: string, saved?: PlayerSession | null) => {
    setJoining(true);
    setError('');
    const res = await emit('player:join', {
      code: roomCode,
      name: playerName,
      playerId: saved?.playerId,
      resumeToken: saved?.resumeToken,
    });
    setJoining(false);
    if (!res.ok) {
      if (saved) await savePlayerSession(null, roomCode);
      setSession(null);
      setError(res.error || 'ما قدرنا ندخل الغرفة');
      haptics.error();
      return;
    }
    const nextSession: PlayerSession = {
      code: res.code,
      playerId: res.playerId,
      resumeToken: res.resumeToken,
      name: res.name,
    };
    setSession(nextSession);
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
      setConnected(true);
      const targetCode = session?.code || initialCode;
      if (/^\d{4}$/.test(targetCode)) {
        const saved = session || (await getPlayerSession(targetCode));
        if (saved) {
          await joinRoom(targetCode, saved.name, saved);
        }
      }
    });

    socket.on('disconnect', () => setConnected(false));

    socket.on('player:state', (next: any) => {
      syncClock(next.serverTime);
      setState(next);
    });

    socket.on('player:kicked', async () => {
      haptics.error();
      await savePlayerSession(null, code);
      setSession(null);
      setState(null);
      setError('المضيف طلعك من الغرفة');
    });

    socket.on('player:left', async ({ code: leftCode }: { code: string }) => {
      await savePlayerSession(null, leftCode);
      onExit();
    });

    return () => {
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
  const meta = state?.gameType ? GAME_BY_ID[state.gameType] : null;
  const GameComponent = state?.gameType ? PLAYER_COMPONENTS[state.gameType] : null;

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* Topbar */}
      <View style={styles.topbar}>
        <Button
          size="sm"
          variant="ghost"
          icon={session ? 'log-out-outline' : 'arrow-forward'}
          title={session ? 'خروج' : 'رجوع'}
          onPress={session ? leaveRoom : onExit}
        />
        <Text style={styles.brand}>{meta ? meta.name : 'دخول الغرفة'}</Text>
        {state?.me ? (
          <Pill text={`${state.me.name}${typeof state.me.score === 'number' ? ` · ${state.me.score}` : ''}`} />
        ) : (
          <Pill text={code || '—'} />
        )}
      </View>

      {!connected ? <Banner kind="bad" icon="cloud-offline-outline" text="انقطع الاتصال… جاري المحاولة" /> : null}

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {!session || !state ? (
          <Card style={styles.joinCard}>
            <Text style={styles.h1}>ادخل الغرفة</Text>
            {error ? <Banner kind="bad" text={error} /> : null}
            <Text style={styles.label}>رقم الغرفة</Text>
            <TextInput
              style={styles.input}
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
                if (code.length === 4 && name.trim()) joinRoom(code, name.trim());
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

      <NightCrownModal night={state?.night} meId={session?.playerId} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 8,
  },
  brand: { fontFamily: FONTS.extraBold, fontSize: 18, color: COLORS.text },
  scroll: { padding: 16, paddingBottom: 42 },
  joinCard: { gap: 10 },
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
