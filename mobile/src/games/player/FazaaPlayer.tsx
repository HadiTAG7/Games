import React from 'react';
import { StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Banner, Button, Card, Pill, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import type { PlayerGameProps } from './Top10Player';

export function FazaaProgress({ state }: { state: PlayerGameProps['state'] }) {
  const r = state.round;
  return (
    <Card style={styles.card}>
      <Pill text={`العزيمة ${state.roundNumber} من ${state.totalRounds}`} />
      <Text style={styles.title}>{r.completed} من {r.goal} طلب جاهز</Text>
      <Text style={styles.note}>الأخطاء {r.errors} من {r.maxErrors}</Text>
      {state.phase === 'playing' && (r.endsAt ? <TimerBadge endsAt={r.endsAt} /> :
        <Banner kind="info" text={`${r.waiting ? 'ننتظر ٣ جوالات متصلة' : 'المضيف وقّف الوقت'} · باقي ${r.remainingSeconds} ثانية`} />)}
    </Card>
  );
}

export function FazaaPlayer({ state, emit, toast }: PlayerGameProps) {
  const { me, phase, round: r, step } = state;
  async function press(button: string) {
    const res = await emit('player:party-action', { game: 'fazaa', action: 'press', button, step, revision: me.revision });
    if (!res.ok) toast(res.error || 'تعذّر إرسال الضغطة');
  }

  if (phase === 'lobby') {
    return (
      <Card style={styles.card}>
        <Text style={styles.title}>عزيمة الشلة</Text>
        <Text style={styles.note}>{state.rules.instructions}</Text>
        <Text style={styles.note}>انتظر المضيف يبدأ العزيمة</Text>
      </Card>
    );
  }

  if (phase === 'playing') {
    return (
      <View style={styles.wrap}>
        {r.endsAt && me.call ? (
          <>
            <Card style={styles.card}>
              <Pill text="نادِ على الشلة" />
              <Text accessibilityLiveRegion="polite" style={styles.call}>{me.call}</Text>
            </Card>
            <Text style={styles.title}>أزرارك</Text>
            <Text style={styles.note}>إذا أحد طلب شي عندك، اضغط زرّه</Text>
            {me.buttons.map((button: { id: string; label: string }) => (
              <Button key={button.id} size="lg" title={button.label} onPress={() => press(button.id)} />
            ))}
            {me.feedback && <Banner kind={me.feedback === 'right' ? 'good' : 'bad'}
              text={me.feedback === 'right' ? 'صح! تمّ الطلب' : 'ما أحد طلب هالزر. اسمع النداء وجرّب من جديد'} />}
          </>
        ) : r.endsAt ? <Banner kind="info" text="تدخل مع العزيمة الجاية" /> : null}
        <FazaaProgress state={state} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.call}>{phase === 'final' ? `جهّزتوا ${state.wins} من ${state.totalRounds} عزايم` : r.resultText}</Text>
      <FazaaProgress state={state} />
      <Text style={styles.note}>نقاطك في السهرة من فزعة · {me.nightPoints}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  card: { alignItems: 'center', gap: 8 },
  call: { fontFamily: FONTS.extraBold, fontSize: 28, color: COLORS.text, textAlign: 'center' },
  title: { fontFamily: FONTS.bold, fontSize: 20, color: COLORS.text, textAlign: 'center' },
  note: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.muted, textAlign: 'center' },
});
