import React from 'react';
import { StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, SecretHoldCard, StandingsList, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { PlayerGameProps } from './Top10Player';

export function ScamPlayer({ state, emit, toast }: PlayerGameProps) {
  const { me, round, phase, rules } = state;

  const canSwap = me.impostor && !me.swapped && ['roles', 'hints', 'discuss'].includes(phase);

  const secretCard = () => (
    <View style={{ gap: 8 }}>
      <SecretHoldCard
        coverTitle="اضغط عشان تشوف بطاقتك"
        coverSubtitle={`الفئة: ${round?.category?.name ?? ''}`}
        holdToReveal={false}
      >
        {me.impostor ? (
          <>
            <Ionicons name="finger-print" size={38} color="#fb7185" />
            <Text style={[styles.word, { color: '#fb7185' }]}>أنت النصاب!</Text>
            <Text style={styles.muted}>مهمتك السرية:</Text>
            <Text style={styles.mission}>{me.mission?.text}</Text>
          </>
        ) : (
          <>
            <Text style={styles.muted}>الكلمة</Text>
            <Text style={styles.word}>{me.word}</Text>
            <Text style={styles.muted}>لمّح لها بكلمة بدون ما تفضحها</Text>
          </>
        )}
      </SecretHoldCard>
      {canSwap ? (
        <Button
          size="sm"
          variant="ghost"
          icon="refresh-outline"
          title="تبديل المهمة السرية (مرة وحدة)"
          onPress={async () => {
            const res = await emit('player:sc-swap', {});
            if (!res.ok) toast(res.error || 'خطأ');
            else toast('تبدّلت مهمتك', 'ok');
          }}
        />
      ) : null}
    </View>
  );

  if (phase === 'lobby') {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="finger-print-outline" size={44} color="#fb7185" />
        <Text style={styles.h1}>أهلاً {me.name}</Text>
        <Text style={styles.muted}>انتظر المضيف يبدأ اللعبة…</Text>
      </Card>
    );
  }

  if (phase !== 'final' && !me.inRound) {
    return (
      <Card style={styles.centerCard}>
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
        <Text style={styles.muted}>شوف بطاقتك وخلّها سر. المضيف بيبدأ التلميح.</Text>
      </View>
    );
  }

  if (phase === 'hints') {
    const now = round.order[round.hintIndex];
    const mine = now.id === me.id;
    return (
      <View style={styles.wrap}>
        <Banner kind={mine ? 'good' : 'info'} text={mine ? 'دورك! قل كلمة وحدة تلمّح' : `دور ${now.name} يلمّح`} />
        {secretCard()}
      </View>
    );
  }

  if (phase === 'discuss') {
    return (
      <View style={styles.wrap}>
        <Banner kind="info" text="نقاش! اسأل اللي تشك فيه وانتبه للمهمة السرية" />
        <TimerBadge endsAt={round.endsAt} />
        {secretCard()}
      </View>
    );
  }

  if (phase === 'vote') {
    return (
      <View style={styles.wrap}>
        <Text style={styles.h2}>1. مين النصاب؟</Text>
        <View style={styles.grid}>
          {round.order
            .filter((p: any) => p.id !== me.id)
            .map((p: any) => (
              <Button
                key={p.id}
                title={p.name}
                variant={me.vote === p.id ? 'primary' : 'default'}
                accent="#fb7185"
                icon={me.vote === p.id ? 'checkmark-circle' : undefined}
                onPress={async () => {
                  const res = await emit('player:sc-vote', { target: p.id });
                  if (!res.ok) toast(res.error || 'خطأ');
                }}
                style={{ width: '48%' }}
              />
            ))}
        </View>
        <Text style={styles.h2}>2. وش كانت مهمته السرية؟</Text>
        <View style={{ gap: 8 }}>
          {(round.missionChoices ?? []).map((m: any) => (
            <Button
              key={m.id}
              title={m.text}
              variant={me.pick === m.id ? 'primary' : 'default'}
              accent="#fb7185"
              onPress={async () => {
                const res = await emit('player:sc-vote', { mission: m.id });
                if (!res.ok) toast(res.error || 'خطأ');
              }}
            />
          ))}
          <Button
            title="ما لاحظت شي"
            variant={me.pick === rules?.notNoticed ? 'primary' : 'ghost'}
            accent="#fb7185"
            onPress={async () => {
              const res = await emit('player:sc-vote', { mission: rules.notNoticed });
              if (!res.ok) toast(res.error || 'خطأ');
            }}
          />
        </View>
        <Text style={styles.muted}>جاوب {round.voted.length} من {round.order.length}</Text>
      </View>
    );
  }

  if (phase === 'reveal') {
    return (
      <View style={styles.wrap}>
        <Banner kind="info" text={`النصاب كان: ${round.impostor?.name}`} />
        <Card>
          <Text style={styles.muted}>مهمته السرية</Text>
          <Text style={styles.mission}>{round.mission?.text}</Text>
        </Card>
        <Text style={styles.muted}>شوفوا الشاشة…</Text>
      </View>
    );
  }

  if (phase === 'guess') {
    if (me.impostor && me.guessChoices) {
      return (
        <View style={styles.wrap}>
          <Text style={styles.h1}>وش الكلمة؟</Text>
          <Text style={styles.muted}>{round.category.name}</Text>
          <View style={styles.grid}>
            {me.guessChoices.map((w: string) => (
              <Button
                key={w}
                title={w}
                onPress={async () => {
                  const res = await emit('player:sc-guess', { word: w });
                  if (!res.ok) toast(res.error || 'خطأ');
                }}
                style={{ width: '48%' }}
              />
            ))}
          </View>
        </View>
      );
    }
    return <Banner kind="info" text={`${round.impostor?.name} يخمّن الكلمة…`} />;
  }

  if (phase === 'roundOver') {
    const gained = round.gains?.[me.id] ?? 0;
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>الكلمة كانت</Text>
          <Text style={styles.word}>{round.word}</Text>
        </Card>
        <Banner
          kind={gained > 0 ? 'good' : gained < 0 ? 'bad' : 'neutral'}
          text={gained > 0 ? `كسبت +${gained}` : gained < 0 ? `خسرت ${gained}` : 'ما كسبت شي هالجولة'}
        />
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
        {state.punishment?.result ? <Banner kind="bad" text={`العقاب: ${state.punishment.result}`} /> : null}
      </Card>
      <StandingsList rows={state.standings} highlightId={me.id} showGain={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  centerCard: { alignItems: 'center', gap: 10 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 24, color: COLORS.text, textAlign: 'center' },
  h2: { fontFamily: FONTS.bold, fontSize: 17, color: COLORS.text },
  word: { fontFamily: FONTS.extraBold, fontSize: 26, color: COLORS.accent, textAlign: 'center' },
  mission: { fontFamily: FONTS.bold, fontSize: 16, color: COLORS.text, textAlign: 'center' },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
});
