import React from 'react';
import { StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, Pill, StandingsList, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { PlayerGameProps } from './Top10Player';

export function WhoPlayer({ state, emit, toast }: PlayerGameProps) {
  const { me, round, phase } = state;

  if (phase === 'lobby') {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="hand-left-outline" size={44} color="#c084fc" />
        <Text style={styles.h1}>أهلاً {me.name}</Text>
        <Text style={styles.muted}>انتظر المضيف يبدأ اللعبة…</Text>
      </Card>
    );
  }

  if (phase === 'question') {
    return (
      <View style={styles.wrap}>
        <Text style={styles.muted}>سؤال {round.number} من {round.total}</Text>
        <TimerBadge endsAt={round.endsAt} />
        <Card>
          <Text style={styles.question}>{round.question}</Text>
        </Card>
        <View style={styles.grid}>
          {(state.players ?? []).map((p: any) => (
            <Button
              key={p.id}
              title={p.id === me.id ? `${p.name} (أنت)` : p.name}
              variant={me.vote === p.id ? 'primary' : 'default'}
              accent="#c084fc"
              icon={me.vote === p.id ? 'checkmark-circle' : undefined}
              onPress={async () => {
                const res = await emit('player:who-vote', { target: p.id });
                if (!res.ok) toast(res.error || 'خطأ');
              }}
              style={{ width: '48%' }}
            />
          ))}
        </View>
        <Text style={styles.muted}>
          صوّت {round.votedCount} من {round.voterCount}
        </Text>
      </View>
    );
  }

  if (phase === 'reveal') {
    const topNames = (round.result?.top ?? []).map((t: any) => t.name).join(' و ');
    return (
      <View style={styles.wrap}>
        <Text style={styles.muted}>{round.question}</Text>
        <Banner
          kind={me.guessed ? 'good' : !me.vote ? 'bad' : 'info'}
          text={
            topNames
              ? `الأغلبية اختارت: ${topNames}${me.guessed ? ' · خمّنت صح! +1' : ''}`
              : 'ما فيه أغلبية هالمرة'
          }
        />
        {round.result?.tally?.length ? (
          <Card>
            {round.result.tally.map((row: any) => (
              <View key={row.id} style={styles.tallyRow}>
                <Text style={styles.tallyName}>{row.name}</Text>
                <Pill text={`${row.votes} صوت`} />
              </View>
            ))}
          </Card>
        ) : null}
        <StandingsList rows={state.standings} highlightId={me.id} showGain={false} />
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
  question: { fontFamily: FONTS.extraBold, fontSize: 21, color: COLORS.text, textAlign: 'center', lineHeight: 32 },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  tallyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  tallyName: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.text },
});
