import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, StandingsList, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { haptics } from '../../lib/haptics';
import { PlayerGameProps } from './Top10Player';

export function TruthPlayer({ state, emit, toast }: PlayerGameProps) {
  const { me, round, phase } = state;
  const [sending, setSending] = useState<boolean | null>(null);

  const answer = async (val: boolean) => {
    if (sending !== null || me.answer !== null) return;
    setSending(val);
    haptics.medium();
    const res = await emit('player:tf-answer', { answer: val });
    setSending(null);
    if (!res.ok) toast(res.error || 'خطأ');
  };

  if (phase === 'lobby') {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="checkmark-done-circle-outline" size={44} color="#38bdf8" />
        <Text style={styles.h1}>أهلاً {me.name}</Text>
        <Text style={styles.muted}>انتظر المضيف يبدأ اللعبة…</Text>
      </Card>
    );
  }

  if (phase === 'statement') {
    const mine = me.answer ?? sending;
    return (
      <View style={styles.wrap}>
        <Text style={styles.muted}>عبارة {round.number} من {round.total}</Text>
        <TimerBadge endsAt={round.endsAt} />
        <Card>
          <Text style={styles.statement}>{round.statement}</Text>
        </Card>
        <View style={styles.btnRow}>
          <Button
            title="صح"
            icon="checkmark-circle"
            variant={mine === true ? 'good' : 'default'}
            size="lg"
            disabled={mine !== null}
            onPress={() => answer(true)}
            style={{ flex: 1, minHeight: 84 }}
          />
          <Button
            title="خطأ"
            icon="close-circle"
            variant={mine === false ? 'danger' : 'default'}
            size="lg"
            disabled={mine !== null}
            onPress={() => answer(false)}
            style={{ flex: 1, minHeight: 84 }}
          />
        </View>
        <Text style={styles.muted}>
          {mine === null ? 'أول ضغطة هي جوابك، والأسرع ياخذ نقاط أكثر' : `جوابك: ${mine ? 'صح' : 'خطأ'} · انتظر الكشف`}
        </Text>
      </View>
    );
  }

  if (phase === 'reveal') {
    return (
      <View style={styles.wrap}>
        <Text style={styles.muted}>{round.statement}</Text>
        <Banner
          kind={me.answer === null ? 'bad' : me.right ? 'good' : 'bad'}
          text={me.answer === null ? 'ما جاوبت هالمرة' : me.right ? `صح! +${me.gained}` : 'غلط هالمرة'}
        />
        <Card style={styles.centerCard}>
          <Text style={styles.h2}>الإجابة الصحيحة: {round.result?.answer ? 'صح' : 'خطأ'}</Text>
          {round.result?.note ? <Text style={styles.muted}>{round.result.note}</Text> : null}
        </Card>
        <StandingsList rows={state.standings} highlightId={me.id} />
      </View>
    );
  }

  const won = me.rank === 1 && me.score > 0;
  return (
    <View style={styles.wrap}>
      <Card style={styles.centerCard}>
        <Ionicons name={won ? 'trophy' : 'game-controller-outline'} size={52} color={COLORS.accent} />
        <Text style={styles.h1}>{won ? 'أنت الفائز!' : 'انتهت اللعبة'}</Text>
      </Card>
      <StandingsList rows={state.standings} highlightId={me.id} showGain={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  centerCard: { alignItems: 'center', gap: 10 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 24, color: COLORS.text, textAlign: 'center' },
  h2: { fontFamily: FONTS.bold, fontSize: 18, color: COLORS.accent, textAlign: 'center' },
  statement: { fontFamily: FONTS.extraBold, fontSize: 22, color: COLORS.text, textAlign: 'center', lineHeight: 34 },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  btnRow: { flexDirection: 'row', gap: 12 },
});
