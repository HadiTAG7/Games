import React from 'react';
import { StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Card, Pill, TeamScoreboard, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { otherTeam, teamLabel } from '../../lib/format';
import { PlayerGameProps } from './Top10Player';

export function SeenPlayer({ state }: PlayerGameProps) {
  const { me, phase, current } = state;
  const team = me.team as 'red' | 'blue' | null;
  const names = state.settings?.teamNames;

  const activeTeam = phase === 'steal' && current ? otherTeam(current.team) : current?.team ?? state.turn;
  const mine = activeTeam === team;

  if (phase === 'lobby') {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="help-circle-outline" size={44} color="#4da3ff" />
        <Text style={styles.h1}>أهلاً {me.name}</Text>
        {team ? <Pill text={`فريقك: ${teamLabel(team, names)}`} /> : null}
        <Text style={styles.muted}>انتظر المضيف يختار الفئات ويبدأ…</Text>
      </Card>
    );
  }

  if (phase === 'board') {
    return (
      <View style={styles.wrap}>
        <Banner
          kind={mine ? 'good' : 'info'}
          text={mine ? 'دوركم! قولوا للمضيف أي سؤال تبون' : `دور ${teamLabel(state.turn, names)} يختار سؤال`}
        />
        <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
        <View style={styles.catGrid}>
          {(state.board ?? []).map((cat: any) => (
            <Card key={cat.id} style={styles.catCard}>
              <Text style={styles.catTitle} numberOfLines={1}>{cat.name}</Text>
              <View style={styles.tilesRow}>
                {cat.tiles.map((t: any) => (
                  <View key={t.id} style={[styles.tile, t.used ? styles.tileUsed : null]}>
                    <Text style={styles.tileText}>{t.value}</Text>
                  </View>
                ))}
              </View>
            </Card>
          ))}
        </View>
      </View>
    );
  }

  if (phase === 'picked') {
    return (
      <View style={styles.wrap}>
        <Banner kind={mine ? 'good' : 'info'} text={mine ? 'دوركم! تبون وسيلة مساعدة قبل السؤال؟' : `${teamLabel(current.team, names)} اختار سؤال`} />
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>{current.category?.name}</Text>
          <Text style={styles.bigVal}>{current.value}</Text>
        </Card>
        <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
      </View>
    );
  }

  if (phase === 'question' || phase === 'steal') {
    return (
      <View style={styles.wrap}>
        <Banner
          kind={mine ? 'good' : 'info'}
          text={phase === 'steal' ? `فرصة ${teamLabel(activeTeam, names)} يسرق النقاط!` : `${teamLabel(activeTeam, names)} يجاوب`}
        />
        <TimerBadge endsAt={current?.endsAt} />
        <Card style={styles.centerCard}>
          <Pill text={`${current.category?.name} · ${current.value}`} />
          <Text style={styles.question}>{typeof current.question === 'string' ? current.question : current.question?.q}</Text>
        </Card>
        <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
      </View>
    );
  }

  if (phase === 'reveal') {
    const winner = current?.result?.winner;
    return (
      <View style={styles.wrap}>
        <Banner
          kind={winner ? (winner === team ? 'good' : 'bad') : 'neutral'}
          text={winner ? `كسبها ${teamLabel(winner, names)} (+${current.result.points})` : 'محد جابها هالمرة'}
        />
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>الجواب</Text>
          <Text style={styles.bigAns}>{current.answer}</Text>
        </Card>
        <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
      </View>
    );
  }

  const winner = state.winner;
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
  bigVal: { fontFamily: FONTS.extraBold, fontSize: 44, color: COLORS.accent },
  bigAns: { fontFamily: FONTS.extraBold, fontSize: 24, color: COLORS.good, textAlign: 'center' },
  question: { fontFamily: FONTS.extraBold, fontSize: 20, color: COLORS.text, textAlign: 'center', lineHeight: 30 },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  catGrid: { gap: 8 },
  catCard: { padding: 12, gap: 8 },
  catTitle: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.text },
  tilesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(77,163,255,0.22)',
  },
  tileUsed: { opacity: 0.25 },
  tileText: { fontFamily: FONTS.extraBold, fontSize: 14, color: '#fff' },
});
