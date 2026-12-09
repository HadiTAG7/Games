import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Card, Pill, TeamScoreboard } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { resolveMediaUrl, teamLabel } from '../../lib/format';
import { serverNow } from '../../lib/socket';
import { PlayerGameProps } from './Top10Player';

function formatClock(ms: number): string {
  const s = Math.max(0, ms / 1000);
  return s < 10 ? s.toFixed(1) : String(Math.ceil(s));
}

export function DualClocks({ round, teamNames }: { round: any; teamNames?: any }) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!round || round.paused) return;
    const id = setInterval(() => setTick((t) => t + 1), 150);
    return () => clearInterval(id);
  }, [round?.paused, round?.active, round?.startedAt]);

  const clockMs = (team: 'red' | 'blue') => {
    const base = round?.clocks?.[team] ?? 0;
    if (round?.paused || round?.active !== team || !round?.startedAt) return base;
    return Math.max(0, base - Math.max(0, serverNow() - round.startedAt));
  };

  return (
    <View style={styles.clocksRow}>
      {(['red', 'blue'] as const).map((t) => {
        const ms = clockMs(t);
        const active = round?.active === t && !round?.paused;
        return (
          <View
            key={t}
            style={[
              styles.clockBox,
              {
                backgroundColor: t === 'red' ? COLORS.redBg : COLORS.blueBg,
                borderColor: active ? COLORS.accent : 'transparent',
              },
            ]}
          >
            <Text style={styles.clockLabel}>{teamLabel(t, teamNames)}</Text>
            <Text style={styles.clockVal}>{formatClock(ms)}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function TimePlayer({ state, serverUrl }: PlayerGameProps) {
  const { me, phase, round } = state;
  const team = me.team as 'red' | 'blue' | null;
  const names = state.settings?.teamNames;

  if (phase === 'lobby') {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="timer-outline" size={44} color="#ff8a3d" />
        <Text style={styles.h1}>أهلاً {me.name}</Text>
        {team ? <Pill text={`فريقك: ${teamLabel(team, names)}`} /> : null}
        <Text style={styles.muted}>انتظر المضيف يبدأ اللعبة…</Text>
      </Card>
    );
  }

  if (phase === 'wheel' || phase === 'ready') {
    const redName = state.duel?.red?.name ?? teamLabel('red', names);
    const blueName = state.duel?.blue?.name ?? teamLabel('blue', names);
    return (
      <View style={styles.wrap}>
        <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
        <Card style={styles.centerCard}>
          <Ionicons name="sync-circle-outline" size={48} color="#ff8a3d" />
          <Text style={styles.h1}>
            {phase === 'wheel' ? 'المضيف بيدوّر العجلة…' : round?.category?.name ?? 'استعد!'}
          </Text>
          <Pill text={`${redName} ضد ${blueName}`} />
        </Card>
      </View>
    );
  }

  if (phase === 'playing') {
    const activePlayer = state.duel?.[round.active];
    const mine = activePlayer?.id === me.id;
    const imgUrl = round.card?.img ? resolveMediaUrl(serverUrl, round.card.img) : null;
    return (
      <View style={styles.wrap}>
        <Banner
          kind={round.paused ? 'neutral' : mine ? 'good' : 'info'}
          text={
            round.paused
              ? 'المضيف وقّف الوقت'
              : mine
                ? 'دورك! قل الجواب بصوت عالي'
                : `دور ${activePlayer?.name ?? teamLabel(round.active, names)}`
          }
        />
        <DualClocks round={round} teamNames={names} />
        <Card style={styles.centerCard}>
          <Pill text={`${round.category?.name} · صورة ${round.cardNumber}`} />
          {imgUrl ? (
            <Image source={{ uri: imgUrl }} style={styles.cardImg} resizeMode="contain" />
          ) : (
            <Text style={styles.cardFaceText}>{round.card?.face || '—'}</Text>
          )}
        </Card>
      </View>
    );
  }

  if (phase === 'roundOver') {
    const winner = round?.result?.winner;
    return (
      <View style={styles.wrap}>
        <Banner
          kind={winner ? (winner === team ? 'good' : 'bad') : 'neutral'}
          text={winner ? `فاز بالجولة: ${teamLabel(winner, names)}` : 'تعادل في الجولة'}
        />
        <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
        <Card>
          <Text style={styles.h2}>صور الجولة ({round?.category?.name})</Text>
          {(round?.recap ?? []).map((item: any, i: number) => (
            <Text key={i} style={styles.recapItem}>
              • {item.answer}
            </Text>
          ))}
        </Card>
      </View>
    );
  }

  const winner = state.matchWinner;
  const won = winner && winner === team;
  return (
    <View style={styles.wrap}>
      <Card style={styles.centerCard}>
        <Ionicons name={won ? 'trophy' : 'game-controller-outline'} size={52} color={COLORS.accent} />
        <Text style={styles.h1}>{winner ? (won ? 'فريقكم فاز!' : `فاز ${teamLabel(winner, names)}`) : 'تعادل!'}</Text>
      </Card>
      <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  centerCard: { alignItems: 'center', gap: 10 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 24, color: COLORS.text, textAlign: 'center' },
  h2: { fontFamily: FONTS.bold, fontSize: 17, color: COLORS.text },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  clocksRow: { flexDirection: 'row', gap: 10 },
  clockBox: {
    flex: 1,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    borderWidth: 2,
  },
  clockLabel: { fontFamily: FONTS.bold, fontSize: 14, color: COLORS.text },
  clockVal: { fontFamily: FONTS.extraBold, fontSize: 32, color: '#fff' },
  cardImg: { width: '100%', height: 220, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.2)' },
  cardFaceText: { fontFamily: FONTS.extraBold, fontSize: 32, color: COLORS.accent, textAlign: 'center', paddingVertical: 32 },
  recapItem: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted },
});
