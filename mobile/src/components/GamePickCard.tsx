import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { RoomText as Text } from './Majlis';
import { Button, Card, TimerBadge } from './UI';
import { COLORS, FONTS } from '../theme';
import { EmitFn } from '../types';

type GamePickOption = { id: string; name: string; count: number };
type Poll = {
  id: string; quick: boolean; phase: 'voting' | 'tie' | 'blocked'; endsAt: number;
  leaders: string[]; options: GamePickOption[]; total: number; myVote?: string;
  error?: string; winner?: string;
};

export function useGamePickResult(state: {
  gamePick?: Poll; lastGamePick?: { id: string; winner: string; options: GamePickOption[] };
} | null, toast: (msg: string, kind: 'ok') => void) {
  const previous = useRef<string | undefined>();
  useEffect(() => {
    const result = state?.lastGamePick;
    if (result && previous.current === result.id) {
      const winner = result.options.find((o) => o.id === result.winner);
      if (winner) toast(`اختيار الشلة: ${winner.name} · الأصوات: ${winner.count}`, 'ok');
    }
    previous.current = state?.gamePick?.id;
  }, [state, toast]);
}

export function GamePickCard({ poll, host, send }: { poll?: Poll; host?: boolean; send: EmitFn }) {
  if (!poll) return (
    <Card style={styles.card}>
      <Text style={styles.title}>وش نلعب؟</Text>
      <Text style={styles.detail}>اختاروا لعبتكم الجاية بتصويت مدته ٢٠ ثانية.</Text>
      <Button title="رشّح ثلاث ألعاب" variant="primary" onPress={() => send('host:pick-open', { quick: false })} />
      <Button title="ألعاب سريعة" onPress={() => send('host:pick-open', { quick: true })} />
    </Card>
  );
  const voting = poll.phase === 'voting';
  const subtitle = voting ? (host ? 'صوّتوا من جوالاتكم' : poll.myVote ? 'تم تسجيل صوتك' : 'اختر اللعبة اللي تبيها')
    : poll.phase === 'tie' ? (poll.total ? 'تعادلت الأصوات. المضيف يحسم الاختيار.' : 'ما وصل أي صوت. المضيف يختار اللعبة.')
      : poll.error;
  return (
    <Card style={styles.card}>
      <Text style={styles.title}>وش نلعب؟</Text>
      <Text style={styles.detail}>{poll.quick ? 'ألعاب سريعة' : 'كل الألعاب'}</Text>
      <Text style={styles.detail}>{subtitle}</Text>
      {voting && <TimerBadge endsAt={poll.endsAt} />}
      {poll.options.map((option) => {
        const decide = host && poll.phase === 'tie' && poll.leaders.includes(option.id);
        const vote = !host && voting && !poll.myVote;
        const title = `${option.name} · ${option.count}${poll.myVote === option.id ? ' · صوتك' : ''}`;
        return decide || vote
          ? <Button key={option.id} title={title} variant={decide ? 'primary' : 'default'}
              onPress={() => send(vote ? 'player:pick-vote' : 'host:pick-resolve', { id: poll.id, choice: option.id })} />
          : <View key={option.id} style={styles.row}><Text style={styles.label}>{title}</Text></View>;
      })}
      <Text style={styles.detail}>مجموع الأصوات: {poll.total}</Text>
      {host && poll.phase === 'blocked' && <Button title="حاول تبدأ اللعبة" variant="primary"
        onPress={() => send('host:pick-resolve', { id: poll.id, choice: poll.winner })} />}
      {host && <Button title="إلغاء التصويت" variant="ghost" onPress={() => send('host:pick-cancel', { id: poll.id })} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, marginBottom: 12 },
  title: { color: COLORS.text, fontFamily: FONTS.extraBold, fontSize: 22, textAlign: 'center' },
  detail: { color: COLORS.muted, fontFamily: FONTS.medium, textAlign: 'center' },
  row: { padding: 12, borderColor: COLORS.border, borderWidth: 1, borderRadius: 12 },
  label: { color: COLORS.text, fontFamily: FONTS.medium, textAlign: 'center' },
});
