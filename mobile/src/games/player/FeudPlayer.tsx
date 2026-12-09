import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, Pill, TeamScoreboard, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { otherTeam, teamLabel } from '../../lib/format';
import { haptics } from '../../lib/haptics';
import { PlayerGameProps } from './Top10Player';

export function FeudPlayer({ state, emit, toast }: PlayerGameProps) {
  const { me, phase, round, fast } = state;
  const team = me.team as 'red' | 'blue' | null;
  const names = state.settings?.teamNames;

  const [fastAnswers, setFastAnswers] = useState<string[]>(['', '', '', '', '']);
  const [duplicates, setDuplicates] = useState<number[]>([]);
  const [pressedStep, setPressedStep] = useState<number | null>(null);

  useEffect(() => {
    if (phase === 'fast') {
      setFastAnswers(['', '', '', '', '']);
      setDuplicates([]);
    }
  }, [phase, fast?.stage]);

  const buzz = async () => {
    if (pressedStep === state.step) return;
    setPressedStep(state.step);
    haptics.heavy();
    const res = await emit('player:ff-buzz', {});
    if (!res.ok) toast(res.error || 'خطأ');
  };

  const syncFast = async (answers: string[], done = false) => {
    const res = await emit('player:ff-fast', { answers, done });
    if (!res.ok) {
      toast(res.error || 'خطأ');
      return;
    }
    const dups: number[] = res.duplicates ?? [];
    setDuplicates(dups);
    if (dups.length) {
      haptics.error();
      setFastAnswers((prev) => prev.map((v, i) => (dups.includes(i) ? '' : v)));
    } else if (done) {
      haptics.success();
    }
  };

  if (phase === 'lobby') {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="stats-chart-outline" size={44} color="#ffd23f" />
        <Text style={styles.h1}>أهلاً {me.name}</Text>
        {team ? <Pill text={`فريقك: ${teamLabel(team, names)}`} /> : null}
        <Text style={styles.muted}>انتظر المضيف يبدأ اللعبة…</Text>
      </Card>
    );
  }

  if (phase === 'fast') {
    const meIndex = (fast?.players ?? []).findIndex((p: any) => p?.id === me.id);
    if (meIndex !== fast.stage) {
      return (
        <View style={styles.wrap}>
          <Card style={styles.centerCard}>
            <Ionicons name="flash" size={42} color={COLORS.accent} />
            <Text style={styles.h1}>المال السريع</Text>
            <Text style={styles.muted}>{fast.players[fast.stage]?.name ?? 'اللاعب'} يجاوب الحين…</Text>
            <TimerBadge endsAt={fast.endsAt} />
            {meIndex === 1 ? <Banner kind="info" text="لا تسمع أجوبة اللاعب الأول، بعدها دورك!" /> : null}
          </Card>
        </View>
      );
    }
    return (
      <View style={styles.wrap}>
        <View style={styles.rowBetween}>
          <Text style={styles.h1}>المال السريع — دورك!</Text>
          <TimerBadge endsAt={fast.endsAt} />
        </View>
        {(fast.questions ?? []).map((q: any, i: number) => (
          <Card key={i}>
            <Text style={styles.qSmall}>{i + 1}. {q.q}</Text>
            <TextInput
              style={[styles.input, duplicates.includes(i) ? { borderColor: COLORS.bad } : null]}
              value={fastAnswers[i]}
              onChangeText={(val) => {
                const next = [...fastAnswers];
                next[i] = val;
                setFastAnswers(next);
              }}
              onEndEditing={() => syncFast(fastAnswers, false)}
              placeholder="جوابك السريع…"
              placeholderTextColor={COLORS.muted}
              maxLength={40}
            />
            {duplicates.includes(i) ? <Text style={styles.dup}>مكرر! جاوب غيره</Text> : null}
          </Card>
        ))}
        <Button title="خلصت" variant="primary" size="lg" onPress={() => syncFast(fastAnswers, true)} />
      </View>
    );
  }

  if (phase === 'fastSetup' || phase === 'fastReview') {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="flash" size={44} color={COLORS.accent} />
        <Text style={styles.h1}>المال السريع</Text>
        <Text style={styles.muted}>
          {phase === 'fastSetup'
            ? `${teamLabel(fast?.team, names)} يحاولون يجمعون ${fast?.target} نقطة`
            : `المجموع: ${fast?.shownTotal ?? 0} من ${fast?.target ?? 200}`}
        </Text>
      </Card>
    );
  }

  if (phase === 'final') {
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

  const f = round?.faceoff;
  const inFaceoff = phase === 'faceoff' && Object.values(f?.players ?? {}).some((p: any) => p?.id === me.id);
  const canBuzz = inFaceoff && !f?.turn;

  return (
    <View style={styles.wrap}>
      <View style={styles.rowBetween}>
        <Pill text={`الجولة ${state.roundNumber}`} />
        <Pill text={`المجموع: ${round?.pot ?? 0}`} color={COLORS.accent} />
        <Pill text={`أخطاء: ${'✕'.repeat(round?.strikes ?? 0) || '—'}`} color={COLORS.bad} />
      </View>

      {canBuzz ? (
        <Pressable
          onPressIn={buzz}
          style={({ pressed }) => [
            styles.buzzer,
            { backgroundColor: team === 'blue' ? COLORS.blue : COLORS.red, transform: [{ scale: pressed ? 0.95 : 1 }] },
          ]}
        >
          <Ionicons name="notifications" size={40} color="#fff" />
          <Text style={styles.buzzerText}>اضغط لو عرفت!</Text>
        </Pressable>
      ) : (
        <Banner
          kind="info"
          text={
            phase === 'faceoff'
              ? f?.turn
                ? `${teamLabel(f.turn, names)} يجاوب`
                : 'مواجهة البازر!'
              : phase === 'choose'
                ? `${teamLabel(round.control, names)} يقررون: نلعب ولا نمرر؟`
                : phase === 'play'
                  ? `دور ${teamLabel(round.playing, names)} يجاوبون`
                  : phase === 'steal'
                    ? `فرصة ${teamLabel(otherTeam(round.playing), names)} يسرق ${round.pot} نقطة!`
                    : `انتهت الجولة`
          }
        />
      )}

      <Text style={styles.question}>{round?.q}</Text>

      <View style={{ gap: 6 }}>
        {(round?.slots ?? []).map((slot: any, i: number) => (
          <View key={i} style={[styles.slot, slot.open ? styles.slotOpen : null]}>
            <Text style={styles.slotRank}>{i + 1}</Text>
            <Text style={styles.slotText}>{slot.open ? slot.a : '• • • • •'}</Text>
            <Text style={styles.slotPts}>{slot.open ? slot.points : ''}</Text>
          </View>
        ))}
      </View>

      <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  centerCard: { alignItems: 'center', gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 22, color: COLORS.text, textAlign: 'center' },
  qSmall: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.text },
  question: { fontFamily: FONTS.extraBold, fontSize: 20, color: COLORS.text, textAlign: 'center', lineHeight: 30 },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  dup: { fontFamily: FONTS.bold, fontSize: 13, color: COLORS.bad },
  input: {
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#fff',
    fontFamily: FONTS.medium,
    fontSize: 16,
    textAlign: 'right',
  },
  buzzer: {
    height: 130,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  buzzerText: { fontFamily: FONTS.extraBold, fontSize: 24, color: '#fff' },
  slot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  slotOpen: { backgroundColor: 'rgba(255,210,63,0.18)', borderWidth: 1, borderColor: COLORS.accent },
  slotRank: { fontFamily: FONTS.extraBold, fontSize: 15, color: COLORS.accent, width: 24 },
  slotText: { flex: 1, fontFamily: FONTS.bold, fontSize: 15, color: COLORS.text, textAlign: 'right' },
  slotPts: { fontFamily: FONTS.extraBold, fontSize: 16, color: COLORS.good },
});
