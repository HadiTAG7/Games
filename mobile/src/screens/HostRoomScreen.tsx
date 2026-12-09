import React, { useEffect, useRef, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { MajlisControls, RoomText as Text, useMajlis, usePublicNarration } from '../components/Majlis';
import { Socket } from 'socket.io-client';
import QRCode from 'react-native-qrcode-svg';
import { Banner, Button, Card, NightCrownModal, Pill } from '../components/UI';
import { GAME_BY_ID, GameId } from '../config';
import { COLORS, FONTS, themeForGame } from '../theme';
import { createRoomSocket, emitAck, syncClock } from '../lib/socket';
import { getHostSession, saveHostSession } from '../lib/storage';
import { haptics } from '../lib/haptics';
import { HostJoinInfo } from '../types';
import { GamePickCard, useGamePickResult } from '../components/GamePickCard';

import { HostLobby } from '../games/host/HostLobby';
import {
  FakerHost,
  HerdHost,
  MafiaHost,
  MysteryHost,
  OutsiderHost,
  ScaleHost,
  ScamHost,
  Top10Host,
  TruthHost,
  WhoHost,
} from '../games/host/HostGamesParty';
import { FeudHost, LettersHost, SeenHost, TimeHost } from '../games/host/HostGamesTeam';

import { FazaaHost } from '../games/host/FazaaHost';
import { DallalHost } from '../games/host/DallalHost';
import { AuctionHost } from '../games/host/AuctionHost';

const HOST_COMPONENTS: Record<string, React.ComponentType<any>> = {
  fazaa: FazaaHost,
  dallal: DallalHost,
  auction: AuctionHost,
  scale: ScaleHost,
  mystery: MysteryHost,
  faker: FakerHost,
  top10: Top10Host,
  herd: HerdHost,
  outsider: OutsiderHost,
  scam: ScamHost,
  mafia: MafiaHost,
  truth: TruthHost,
  who: WhoHost,
  letters: LettersHost,
  feud: FeudHost,
  seen: SeenHost,
  time: TimeHost,
};

export function HostRoomScreen({
  initialGame,
  remoteConnect,
  serverUrl,
  onExit,
  toast,
}: {
  initialGame?: GameId;
  remoteConnect?: { code: string; hostToken: string } | null;
  serverUrl: string;
  onExit: () => void;
  toast: (msg: string, kind?: 'error' | 'ok') => void;
}) {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [info, setInfo] = useState<HostJoinInfo | null>(null);
  const [state, setState] = useState<any>(null);
  useGamePickResult(state, toast);
  const [remoteModal, setRemoteModal] = useState(false);
  const isRemote = info?.isRemote ?? Boolean(remoteConnect);
  const { contrast } = useMajlis();
  const publicScreen = connected && !isRemote && state?.code === info?.code && !state?.night?.crowned && !state?.gamePick;
  const notice = usePublicNarration(info?.code, publicScreen ? state?.publicPrompt : null);

  const act = async (event: string, payload?: Record<string, any>) => {
    const res = await emitAck(socketRef.current, event, payload);
    if (!res.ok && res.error) {
      haptics.error();
      toast(res.error);
    }
    return res;
  };

  useEffect(() => {
    const socket = createRoomSocket(serverUrl);
    socketRef.current = socket;
    let currentHost: { code: string; hostToken: string } | null = remoteConnect ?? null;

    socket.on('connect', async () => {
      let res: any = null;
      if (currentHost) {
        res = await emitAck(socket, 'host:resume', currentHost);
      } else if (!initialGame) {
        const saved = await getHostSession();
        if (saved && !saved.remote) {
          res = await emitAck(socket, 'host:resume', saved);
        }
      }
      if (!res || !res.ok) {
        if (remoteConnect) {
          toast(res?.error || 'رابط التحكم انتهى أو غير صحيح');
          onExit();
          return;
        }
        res = await emitAck(socket, 'host:create', { gameType: initialGame });
      }
      if (!res.ok) {
        toast(res.error || 'تعذّر إنشاء الغرفة');
        return;
      }
      setInfo({
        code: res.code,
        isRemote: res.isRemote ?? Boolean(remoteConnect),
        hostToken: res.hostToken,
        joinUrl: res.joinUrl,
        remoteUrl: res.remoteUrl,
      });
      setConnected(true);
      currentHost = { code: res.code, hostToken: res.hostToken };
      await saveHostSession({ code: res.code, hostToken: res.hostToken, remote: res.isRemote ?? Boolean(remoteConnect) });
    });

    socket.on('disconnect', () => setConnected(false));

    socket.on('host:state', (next: any) => {
      syncClock(next.serverTime);
      setState(next);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [serverUrl]);

  const cancelOrExit = () => {
    if (state && !['lobby', 'final'].includes(state.phase)) {
      Alert.alert('إلغاء القيم', 'تلغي القيم الحالي وترجع للوبي الغرفة؟', [
        { text: 'إلغاء', style: 'cancel' },
        { text: 'رجوع للوبي', style: 'destructive', onPress: () => act('host:restart', {}) },
      ]);
      return;
    }
    onExit();
  };

  const theme = themeForGame(state?.gameType);
  const meta = state?.gameType ? GAME_BY_ID[state.gameType] : null;
  const GameComponent = state?.gameType ? HOST_COMPONENTS[state.gameType] : null;

  return (
    <View style={[styles.root, { backgroundColor: contrast ? '#090a0e' : theme.bg }]}>
      <View style={styles.topbar}>
        <Button
          size="sm"
          variant="ghost"
          icon={state && !['lobby', 'final'].includes(state.phase) ? 'stop-circle-outline' : 'arrow-forward'}
          title={state && !['lobby', 'final'].includes(state.phase) ? 'إلغاء' : 'الرئيسية'}
          onPress={cancelOrExit}
        />
        <Text style={styles.brand}>
          {meta ? `${meta.name} · ${isRemote ? 'ريموت' : 'مضيف'}` : isRemote ? 'ريموت الهوست' : 'غرفة المضيف'}
        </Text>
        <View style={styles.topRight}>
          {info?.remoteUrl && !isRemote ? (
            <Button
              size="sm"
              variant="ghost"
              icon="phone-portrait-outline"
              title={state?.remoteConnected ? 'ريموت متصل' : 'ريموت'}
              onPress={() => setRemoteModal(true)}
            />
          ) : null}
          <Pill text={state?.code || info?.code || '…'} color={COLORS.accent} />
        </View>
      </View>

      {!connected ? <Banner kind="bad" icon="cloud-offline-outline" text="انقطع الاتصال… جاري المحاولة" /> : null}

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <MajlisControls host={!isRemote} />
        {notice ? <Banner text={notice} /> : null}
        {!state || !info ? (
          <Card style={styles.center}>
            <Text style={styles.muted}>جاري فتح الغرفة…</Text>
          </Card>
        ) : state.gamePick ? (
          <GamePickCard poll={state.gamePick} host send={act} />
        ) : state.phase === 'lobby' ? (
          <HostLobby state={state} info={info} act={act} serverUrl={serverUrl} isRemote={isRemote} />
        ) : GameComponent ? (
          <GameComponent state={state} info={info} act={act} serverUrl={serverUrl} isRemote={isRemote} />
        ) : null}
        {info && state?.phase === 'final' && !state.gamePick && <GamePickCard host send={act} />}
      </ScrollView>

      {/* Remote Host QR Modal */}
      <Modal visible={remoteModal} transparent animationType="fade" onRequestClose={() => setRemoteModal(false)}>
        <View style={styles.modalBackdrop}>
          <Card style={styles.modalCard}>
            <Text style={styles.h2}>ريموت الهوست</Text>
            <Text style={styles.muted}>امسح الباركود بجوالك وتتحكم بكل الألعاب من مكانك، ومعك خيار إظهار أو إخفاء الأجوبة لو تلعب معهم:</Text>
            {info?.remoteUrl ? (
              <View style={styles.qrBox}>
                <QRCode value={info.remoteUrl} size={180} backgroundColor="#fff" color="#150c2c" />
              </View>
            ) : null}
            <Button title="إغلاق" variant="primary" onPress={() => setRemoteModal(false)} style={{ width: '100%' }} />
          </Card>
        </View>
      </Modal>

      <NightCrownModal
        night={state?.night}
        onClose={() => act('host:night-crown', { on: false })}
      />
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
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  brand: { fontFamily: FONTS.extraBold, fontSize: 16, color: COLORS.text },
  scroll: { padding: 16, paddingBottom: 42 },
  center: { alignItems: 'center', paddingVertical: 32 },
  h2: { fontFamily: FONTS.extraBold, fontSize: 20, color: COLORS.text, textAlign: 'center' },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', padding: 24 },
  modalCard: { alignItems: 'center', gap: 14 },
  qrBox: { padding: 12, backgroundColor: '#fff', borderRadius: 16 },
});
