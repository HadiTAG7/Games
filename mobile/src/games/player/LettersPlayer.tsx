import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Card, TeamScoreboard, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { teamLabel } from '../../lib/format';
import { haptics } from '../../lib/haptics';
import { PlayerGameProps } from './Top10Player';

export function LettersBoardView({
  board,
  currentCell,
  onPick,
}: {
  board: Array<{ letter: string; owner?: 'red' | 'blue' | null }>;
  currentCell?: number | null;
  onPick?: (idx: number) => void;
}) {
  return (
    <View style={styles.board}>
      {(board ?? []).map((cell, idx) => {
        const bg =
          cell.owner === 'red'
            ? COLORS.red
            : cell.owner === 'blue'
              ? COLORS.blue
              : currentCell === idx
                ? COLORS.accent
                : 'rgba(255,255,255,0.1)';
        const ink = currentCell === idx && !cell.owner ? COLORS.accentInk : '#fff';
        const canTap = Boolean(onPick && !cell.owner);
        return (
          <Pressable
            key={idx}
            disabled={!canTap}
            onPress={() => {
              haptics.light();
              onPick?.(idx);
            }}
            style={[styles.cell, { backgroundColor: bg }]}
          >
            <Text style={[styles.cellLetter, { color: ink }]}>{cell.letter}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function LettersPlayer({ state, emit, toast }: PlayerGameProps) {
  const { me, phase, current } = state;
  const team = me.team as 'red' | 'blue' | null;
  const names = state.settings?.teamNames;
  const [buzzedStep, setBuzzedStep] = useState<number | null>(null);

  const pressBuzzer = async () => {
    if (buzzedStep === state.step) return;
    setBuzzedStep(state.step);
    haptics.heavy();
    const res = await emit('player:buzz', {});
    if (!res.ok) toast(res.error || 'خطأ');
  };

  if (phase === 'lobby') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Ionicons name="grid-outline" size={44} color="#f5b726" />
          <Text style={styles.h1}>أهلاً {me.name}</Text>
          {team ? (
            <Banner
              kind="info"
              text={`فريقك: ${teamLabel(team, names)} (${team === 'red' ? 'من اليمين لليسار ↔' : 'من فوق لتحت ↕'})`}
            />
          ) : null}
          <Text style={styles.muted}>انتظر المضيف يبدأ اللعبة…</Text>
        </Card>
      </View>
    );
  }

  if (phase === 'pick') {
    const mine = state.picker === team;
    return (
      <View style={styles.wrap}>
        <Banner
          kind={mine ? 'good' : 'info'}
          text={mine ? 'دوركم! اختاروا حرف وقولوه للمضيف' : `دور ${teamLabel(state.picker, names)} يختار حرف`}
        />
        <LettersBoardView board={state.board} />
        <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
      </View>
    );
  }

  if (phase === 'question' || phase === 'answer' || phase === 'missed') {
    const locked = team ? current?.locked?.includes(team) : true;
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <View style={styles.letterBadge}>
            <Text style={styles.letterText}>{current?.letter}</Text>
          </View>
          <Text style={styles.question}>{current?.question}</Text>
        </Card>

        {phase === 'question' ? (
          locked ? (
            <Banner kind="bad" text="فريقكم جاوب غلط، الفرصة للفريق الثاني" />
          ) : (
            <Pressable
              onPressIn={pressBuzzer}
              style={({ pressed }) => [
                styles.buzzer,
                {
                  backgroundColor: team === 'blue' ? COLORS.blue : COLORS.red,
                  transform: [{ scale: pressed ? 0.95 : 1 }],
                },
              ]}
            >
              <Ionicons name="notifications" size={42} color="#fff" />
              <Text style={styles.buzzerText}>اضغط!</Text>
            </Pressable>
          )
        ) : phase === 'answer' ? (
          <View style={styles.wrap}>
            <Banner
              kind={current?.buzz?.playerId === me.id ? 'good' : 'info'}
              text={
                current?.buzz?.playerId === me.id
                  ? 'أنت ضغطت أول! جاوب بصوت عالي'
                  : `${current?.buzz?.name || teamLabel(current?.buzz?.team, names)} ضغط أول!`
              }
            />
            <TimerBadge endsAt={current?.buzz?.endsAt} />
          </View>
        ) : (
          <Banner kind="neutral" text="الفريقين غلطوا، المضيف بيقرر" />
        )}

        <LettersBoardView board={state.board} currentCell={current?.cell} />
        <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
      </View>
    );
  }

  if (phase === 'roundOver') {
    const won = state.result?.winner === team;
    return (
      <View style={styles.wrap}>
        <Banner
          kind={won ? 'good' : 'bad'}
          text={won ? 'فريقكم وصّل وكسب الجولة!' : `فاز ${teamLabel(state.result?.winner, names)} بالجولة`}
        />
        <LettersBoardView board={state.board} />
        <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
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
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  question: { fontFamily: FONTS.extraBold, fontSize: 20, color: COLORS.text, textAlign: 'center', lineHeight: 30 },
  letterBadge: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterText: { fontFamily: FONTS.extraBold, fontSize: 30, color: COLORS.accentInk },
  buzzer: {
    height: 150,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  buzzerText: { fontFamily: FONTS.extraBold, fontSize: 28, color: '#fff' },
  board: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
  },
  cell: {
    width: '18%',
    aspectRatio: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellLetter: { fontFamily: FONTS.extraBold, fontSize: 20 },
});
