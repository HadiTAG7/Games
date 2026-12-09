import React from 'react';
import { StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, SecretHoldCard, StandingsList, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { PlayerGameProps } from './Top10Player';

export function OutsiderPlayer({ state, emit, toast }: PlayerGameProps) {
  const { me, round, phase } = state;

  const secretCard = () => (
    <SecretHoldCard
      coverTitle="اضغط مطولاً عشان تشوف بطاقتك"
      coverSubtitle={`الفئة: ${round?.category?.name ?? ''}`}
      holdToReveal
    >
      {me.outsider ? (
        <>
          <Ionicons name="eye-off" size={38} color="#ff4f8b" />
          <Text style={[styles.word, { color: '#ff4f8b' }]}>أنت برا السالفة!</Text>
          <Text style={styles.muted}>جارِهم بالأسئلة وحاول تعرف وش السالفة</Text>
        </>
      ) : (
        <>
          <Text style={styles.muted}>السالفة هي</Text>
          <Text style={styles.word}>{me.word}</Text>
          <Text style={styles.muted}>لا تفضحها، بس بيّن إنك تعرفها</Text>
        </>
      )}
    </SecretHoldCard>
  );

  if (phase === 'lobby') {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="eye-off-outline" size={44} color="#ff4f8b" />
        <Text style={styles.h1}>أهلاً {me.name}</Text>
        <Text style={styles.muted}>انتظر المضيف يبدأ اللعبة…</Text>
      </Card>
    );
  }

  if (phase !== 'final' && !me.inRound) {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="hourglass-outline" size={44} color={COLORS.accent} />
        <Text style={styles.h1}>دخلت والجولة شغّالة</Text>
        <Text style={styles.muted}>تلعب معهم من الجولة الجاية.</Text>
      </Card>
    );
  }

  if (phase === 'roles') {
    return (
      <View style={styles.wrap}>
        <Text style={styles.muted}>جولة {state.roundNumber} من {state.totalRounds}</Text>
        {secretCard()}
        <Text style={styles.muted}>شوف بطاقتك وخلّها سر. المضيف بيبدأ الأسئلة.</Text>
      </View>
    );
  }

  if (phase === 'asking') {
    const pair = round.pairs[round.askIndex];
    const line =
      pair.asker.id === me.id
        ? `دورك! اسأل ${pair.target.name}`
        : pair.target.id === me.id
          ? `${pair.asker.name} بيسألك`
          : `${pair.asker.name} يسأل ${pair.target.name}`;
    return (
      <View style={styles.wrap}>
        <Banner kind={pair.asker.id === me.id || pair.target.id === me.id ? 'good' : 'info'} text={line} />
        {secretCard()}
      </View>
    );
  }

  if (phase === 'free') {
    return (
      <View style={styles.wrap}>
        <Banner kind="info" text="أسئلة حرة! اسأل أي أحد" />
        <TimerBadge endsAt={round.endsAt} />
        {secretCard()}
      </View>
    );
  }

  if (phase === 'vote') {
    return (
      <View style={styles.wrap}>
        <Text style={styles.h1}>مين برا السالفة؟</Text>
        <View style={styles.grid}>
          {round.players
            .filter((p: any) => p.id !== me.id)
            .map((p: any) => (
              <Button
                key={p.id}
                title={p.name}
                variant={me.vote === p.id ? 'primary' : 'default'}
                accent="#ff4f8b"
                icon={me.vote === p.id ? 'checkmark-circle' : undefined}
                onPress={async () => {
                  const res = await emit('player:os-vote', { target: p.id });
                  if (!res.ok) toast(res.error || 'خطأ');
                }}
                style={{ width: '48%' }}
              />
            ))}
        </View>
        <Text style={styles.muted}>صوّت {round.voted.length} من {round.players.length}</Text>
        {secretCard()}
      </View>
    );
  }

  if (phase === 'guess') {
    const mine = round.outsiders.find((o: any) => o.id === me.id);
    if (mine && !mine.guessed) {
      return (
        <View style={styles.wrap}>
          <Banner
            kind={mine.caught ? 'bad' : 'good'}
            text={mine.caught ? 'انكشفت! بس لسا تقدر تكسب لو عرفت السالفة' : 'ما انكشفت!'}
          />
          <Text style={styles.h1}>وش السالفة؟</Text>
          <Text style={styles.muted}>{round.category.name} · لو جبتها تاخذ نقطتين</Text>
          <View style={styles.grid}>
            {(me.choices ?? []).map((w: string) => (
              <Button
                key={w}
                title={w}
                variant="default"
                onPress={async () => {
                  const res = await emit('player:os-guess', { word: w });
                  if (!res.ok) toast(res.error || 'خطأ');
                }}
                style={{ width: '48%' }}
              />
            ))}
          </View>
        </View>
      );
    }
    const waiting = round.outsiders.filter((o: any) => !o.guessed).map((o: any) => o.name);
    return (
      <View style={styles.wrap}>
        <Banner
          kind="info"
          text={`اللي برا السالفة: ${round.outsiders.map((o: any) => o.name).join(' و ')}`}
        />
        {waiting.length ? <Text style={styles.muted}>{waiting.join(' و ')} يخمّن السالفة…</Text> : null}
      </View>
    );
  }

  if (phase === 'roundOver') {
    const gained = round.gains?.[me.id] ?? 0;
    return (
      <View style={styles.wrap}>
        {round.aborted ? (
          <Banner kind="bad" text="اللي برا السالفة طلع من الغرفة" />
        ) : (
          <>
            <Card style={styles.centerCard}>
              <Text style={styles.muted}>السالفة كانت</Text>
              <Text style={styles.word}>{round.word}</Text>
            </Card>
            <Banner kind={gained ? 'good' : 'neutral'} text={gained ? `كسبت +${gained} نقطة` : 'ما كسبت شي هالجولة'} />
            <StandingsList rows={state.standings} highlightId={me.id} showGain={false} />
          </>
        )}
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
  word: { fontFamily: FONTS.extraBold, fontSize: 28, color: COLORS.accent, textAlign: 'center' },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
});
