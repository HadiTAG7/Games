import React from 'react';
import { StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, Pill, SecretHoldCard, StandingsList, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { PlayerGameProps } from './Top10Player';

const FK_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  point: 'hand-left-outline',
  fingers: 'hand-right-outline',
  face: 'happy-outline',
  hand: 'hand-left',
  thumbs: 'thumbs-up-outline',
};

export function FakerPlayer({ state, emit, toast }: PlayerGameProps) {
  const { me, round, phase } = state;

  const secretCard = () => (
    <SecretHoldCard
      coverTitle="اضغط مطولاً عشان تشوف مهمتك"
      coverSubtitle={`نوع الحركة: ${round?.categoryName ?? ''}`}
      holdToReveal
    >
      {me.isFaker ? (
        <>
          <Ionicons name="film-outline" size={40} color="#facc15" />
          <Text style={[styles.word, { color: '#facc15' }]}>أنت الممثل!</Text>
          <Text style={styles.sub}>نوع الحركة: {round?.categoryName}</Text>
          <Text style={styles.muted}>{me.fakerHint}</Text>
        </>
      ) : (
        <>
          <Text style={styles.muted}>{round?.categoryName} · {round?.action}</Text>
          <Text style={styles.word}>{round?.prompt}</Text>
          <Text style={styles.muted}>لا تقرأها بصوت عالي! انتظر العدّ التنازلي</Text>
        </>
      )}
    </SecretHoldCard>
  );

  if (phase === 'lobby') {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="film-outline" size={44} color="#facc15" />
        <Text style={styles.h1}>أهلاً {me.name}</Text>
        <Text style={styles.muted}>انتظر المضيف يبدأ اللعبة…</Text>
        <Pill text={`عدد اللاعبين: ${state.playerCount}`} icon="people-outline" />
      </Card>
    );
  }

  if (phase !== 'final' && !me.inRound) {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="hourglass-outline" size={42} color={COLORS.accent} />
        <Text style={styles.h1}>دخلت والجولة شغّالة</Text>
        <Text style={styles.muted}>تلعب معهم من الجولة الجاية.</Text>
      </Card>
    );
  }

  if (phase === 'prompt') {
    return (
      <View style={styles.wrap}>
        <View style={styles.rowCenter}>
          <Pill text={`جولة ${state.roundNumber}/${state.totalRounds} · مهمة ${round.taskNumber}/${round.tasksPerRound}`} />
          <Pill text={round.categoryName} icon={FK_ICONS[round.categoryId] || 'film-outline'} color="#facc15" />
        </View>
        {secretCard()}
        <Text style={styles.muted}>اقرأ مهمتك بالسر واستعد لما يبدأ المضيف العدّ التنازلي!</Text>
      </View>
    );
  }

  if (phase === 'countdown') {
    return (
      <View style={styles.wrap}>
        <View style={styles.rowCenter}>
          <Pill text={round.categoryName} icon={FK_ICONS[round.categoryId] || 'film-outline'} color="#facc15" />
        </View>
        <Text style={styles.h1}>{me.isFaker ? 'مثّل معهم الحين!' : 'استعد… نفّذ مع الكل!'}</Text>
        <TimerBadge endsAt={round.endsAt} />
        <Text style={styles.muted}>{me.isFaker ? me.fakerHint : round.action}</Text>
        {secretCard()}
      </View>
    );
  }

  if (phase === 'discuss') {
    return (
      <View style={styles.wrap}>
        <View style={styles.rowCenter}>
          <Pill text={round.categoryName} icon={FK_ICONS[round.categoryId] || 'film-outline'} color="#facc15" />
        </View>
        <Card style={[styles.centerCard, { borderColor: '#facc15', borderWidth: 1.5 }]}>
          <Text style={styles.muted}>المهمة كانت</Text>
          <Text style={styles.word}>{round.prompt}</Text>
        </Card>
        {me.isFaker ? (
          <Banner kind="bad" text="أنت الممثل! برّر حركتك وحاول تبعد الشك عنك!" />
        ) : (
          <Banner kind="info" text="شوفوا حركات بعض وحقّقوا قبل التصويت!" />
        )}
      </View>
    );
  }

  if (phase === 'vote') {
    return (
      <View style={styles.wrap}>
        <Text style={styles.muted}>{round.prompt}</Text>
        <Text style={styles.h1}>مين الممثل؟</Text>
        <View style={styles.grid}>
          {(round.players ?? [])
            .filter((p: any) => p.id !== me.id)
            .map((p: any) => (
              <Button
                key={p.id}
                title={p.name}
                variant={me.vote === p.id ? 'primary' : 'default'}
                accent="#facc15"
                icon={me.vote === p.id ? 'checkmark-circle' : undefined}
                onPress={async () => {
                  const res = await emit('player:fk-vote', { target: p.id });
                  if (!res.ok) toast(res.error || 'خطأ');
                }}
                style={{ width: '48%' }}
              />
            ))}
        </View>
        <Text style={styles.muted}>صوّت {round.votedCount} من {round.players.length}</Text>
      </View>
    );
  }

  if (phase === 'taskResult') {
    return (
      <View style={styles.wrap}>
        <Banner
          kind={me.isFaker ? 'good' : 'bad'}
          text={me.isFaker ? `نجوت هالمرة! (+${me.taskGained} نقطة)` : 'الممثل نجا هالمرة!'}
        />
        {!me.isFaker && me.taskGained ? (
          <Banner kind="good" text={`أنت صِدته بصوتك! (+${me.taskGained} نقطة)`} />
        ) : null}
        {round.lastResult?.tally?.length ? (
          <Card>
            {round.lastResult.tally.map((row: any) => (
              <View key={row.id} style={styles.tallyRow}>
                <Text style={styles.tallyName}>{row.name}</Text>
                <Pill text={`${row.votes} صوت`} />
              </View>
            ))}
          </Card>
        ) : null}
        <Text style={styles.muted}>انتظر المهمة الجاية لنفس الممثل…</Text>
      </View>
    );
  }

  if (phase === 'roundOver') {
    const gained = round.gains?.[me.id] ?? 0;
    return (
      <View style={styles.wrap}>
        {round.aborted ? (
          <Banner kind="bad" text="الممثل طلع من الغرفة" />
        ) : (
          <>
            <Banner
              kind={round.caught ? (me.isFaker ? 'bad' : 'good') : me.isFaker ? 'good' : 'bad'}
              text={
                round.caught
                  ? me.isFaker
                    ? 'انكشفت!'
                    : `كشفتوا الممثل: ${round.faker?.name}!`
                  : me.isFaker
                    ? 'نجوت من كل المهام! بطل التمثيل!'
                    : `نجا الممثل: كان ${round.faker?.name}`
              }
            />
            {gained ? <Banner kind="good" text={`كسبت في هالجولة +${gained} نقطة`} /> : null}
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
  rowCenter: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 8 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 24, color: COLORS.text, textAlign: 'center' },
  sub: { fontFamily: FONTS.bold, fontSize: 16, color: COLORS.text, textAlign: 'center' },
  word: { fontFamily: FONTS.extraBold, fontSize: 22, color: COLORS.accent, textAlign: 'center', lineHeight: 32 },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  tallyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  tallyName: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.text },
});
