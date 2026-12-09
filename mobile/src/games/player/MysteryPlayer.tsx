import React, { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, Pill, StandingsList, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { PlayerGameProps } from './Top10Player';

const ACCENT = '#2dd4bf';

export function MysteryPlayer({ state, emit, toast }: PlayerGameProps) {
  const { me, round, phase } = state;
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setText(me?.answer ?? '');
  }, [state.step, phase]);

  const sendAnswer = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      toast('اكتب إجابتك أول');
      return;
    }
    setSending(true);
    const res = await emit('player:my-answer', { text: trimmed });
    setSending(false);
    if (!res.ok) toast(res.error || 'تعذّر إرسال الإجابة');
    else toast('انرسلت إجابتك!', 'ok');
  };

  if (phase === 'lobby') {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="search-outline" size={44} color={ACCENT} />
        <Text style={styles.h1}>أهلاً {me.name}</Text>
        <Text style={styles.muted}>انتظر المضيف يبدأ اللعبة…</Text>
        <Pill text={`عدد اللاعبين: ${state.playerCount}`} icon="people-outline" />
      </Card>
    );
  }

  if (phase !== 'final' && !me.inRound) {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="hourglass-outline" size={42} color={ACCENT} />
        <Text style={styles.h1}>دخلت والجولة شغّالة</Text>
        <Text style={styles.muted}>تلعب معهم من الجولة الجاية.</Text>
      </Card>
    );
  }

  if (phase === 'answer') {
    return (
      <View style={styles.wrap}>
        <View style={styles.rowCenter}>
          <Pill text={`جولة ${state.roundNumber} من ${state.totalRounds}`} />
          <Pill text={round.categoryName} icon="search-outline" color={ACCENT} />
        </View>
        {round.endsAt ? <TimerBadge endsAt={round.endsAt} /> : null}
        <Card style={[styles.centerCard, { borderColor: ACCENT, borderWidth: 1.5 }]}>
          <Text style={styles.muted}>سؤالك</Text>
          <Text style={styles.question}>{me.question}</Text>
        </Card>
        {me.answer ? (
          <Banner kind="good" text={`وصلت إجابتك: «${me.answer}» · تقدر تعدلها لين يخلص الكل`} />
        ) : null}
        <Card style={styles.formCard}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder="اكتب إجابتك هنا…"
            placeholderTextColor={COLORS.muted}
            maxLength={state.rules?.maxAnswerLength ?? 100}
            returnKeyType="send"
            onSubmitEditing={sendAnswer}
          />
          <Button
            title={me.answer ? 'تعديل الإجابة' : 'أرسل الإجابة'}
            variant="primary"
            accent={ACCENT}
            size="lg"
            disabled={sending}
            onPress={sendAnswer}
          />
        </Card>
        <Text style={styles.muted}>جاوب {round.answeredCount} من {round.players.length}</Text>
      </View>
    );
  }

  if (phase === 'discuss') {
    const realisedOdd = Boolean(me.question && round.mainQuestion && me.question !== round.mainQuestion);
    return (
      <View style={styles.wrap}>
        <Card style={[styles.centerCard, { borderColor: ACCENT, borderWidth: 1.5 }]}>
          <Text style={styles.muted}>السؤال الحقيقي للجميع</Text>
          <Text style={styles.question}>{round.mainQuestion}</Text>
        </Card>
        {realisedOdd ? (
          <Banner kind="bad" text={`مفاجأة! أنت المجهول! سؤالك كان: «${me.question}» — حاول تبرّر إجابتك!`} />
        ) : (
          <Banner kind="info" text="حللوا الإجابات! مين اللي جوابه غريب وسؤاله غير؟" />
        )}
        <View style={styles.answersList}>
          {(round.answers ?? []).map((a: any) => (
            <Card key={a.id} style={a.id === me.id ? [styles.answerCard, { borderColor: ACCENT }] : styles.answerCard}>
              <Text style={styles.answerName}>{a.name}</Text>
              <Text style={styles.answerText}>{a.text || 'ما جاوب بالوقت'}</Text>
            </Card>
          ))}
        </View>
        <Text style={styles.muted}>انتظر المضيف يفتح التصويت…</Text>
      </View>
    );
  }

  if (phase === 'vote') {
    const realisedOdd = Boolean(me.question && round.mainQuestion && me.question !== round.mainQuestion);
    return (
      <View style={styles.wrap}>
        <Text style={styles.muted}>{round.mainQuestion}</Text>
        <Text style={styles.h1}>مين المجهول؟</Text>
        {realisedOdd ? (
          <Text style={styles.muted}>صوّت لأي شخص عشان تبعد الشبهة عنك!</Text>
        ) : (
          <Text style={styles.muted}>
            {me.vote ? `اخترت ${me.voteName} · تقدر تغيّر لين يقفل التصويت` : 'اختر اللي تشك إنه المجهول'}
          </Text>
        )}
        <View style={styles.answersList}>
          {(round.answers ?? [])
            .filter((a: any) => a.id !== me.id)
            .map((a: any) => (
              <Button
                key={a.id}
                title={`${a.name}: ${a.text || 'ما جاوب'}`}
                variant={me.vote === a.id ? 'primary' : 'default'}
                accent={ACCENT}
                size="lg"
                onPress={async () => {
                  const res = await emit('player:my-vote', { target: a.id });
                  if (!res.ok) toast(res.error || 'تعذّر التصويت');
                }}
              />
            ))}
        </View>
        <Text style={styles.muted}>صوّت {round.votedCount} من {round.players.length}</Text>
      </View>
    );
  }

  if (phase === 'reveal') {
    if (round.aborted) {
      return (
        <View style={styles.wrap}>
          <Banner kind="bad" text="المجهول طلع من الغرفة" />
          <Text style={styles.muted}>انتظر الجولة الجاية…</Text>
        </View>
      );
    }
    const caught = round.result?.caught;
    const gained = round.gains?.[me.id] ?? 0;
    const goodForMe = me.isMystery ? !caught : caught;
    return (
      <View style={styles.wrap}>
        <Banner
          kind={goodForMe ? 'good' : 'bad'}
          text={
            caught
              ? me.isMystery
                ? 'انكشفت!'
                : `كشفتوا المجهول: ${round.mystery?.name}!`
              : me.isMystery
                ? 'نجوت! ما كشفوك!'
                : `نجا المجهول: كان ${round.mystery?.name}`
          }
        />
        {gained > 0 ? <Banner kind="good" text={`كسبت في هالجولة +${gained} نقطة`} /> : null}
        <Card style={[styles.centerCard, { borderColor: '#f43f5e', borderWidth: 1.5 }]}>
          <Text style={[styles.muted, { color: '#fda4af' }]}>سؤال المجهول ({round.mystery?.name}) كان</Text>
          <Text style={styles.question}>{round.oddQuestion}</Text>
        </Card>
        <StandingsList rows={state.standings} highlightId={me.id} showGain={false} />
        <Text style={styles.muted}>
          {state.roundNumber >= state.totalRounds ? 'انتظر النتيجة النهائية…' : 'انتظر الجولة الجاية…'}
        </Text>
      </View>
    );
  }

  const won = me.rank === 1 && me.score > 0;
  return (
    <View style={styles.wrap}>
      <Card style={styles.centerCard}>
        <Ionicons name={won ? 'trophy' : 'game-controller-outline'} size={48} color={ACCENT} />
        <Text style={styles.h1}>{won ? 'أنت الفائز!' : 'انتهت اللعبة'}</Text>
      </Card>
      <StandingsList rows={state.standings} highlightId={me.id} showGain={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  centerCard: { alignItems: 'center', gap: 10 },
  rowCenter: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 22, color: COLORS.text, textAlign: 'center' },
  question: { fontFamily: FONTS.extraBold, fontSize: 20, color: COLORS.text, textAlign: 'center', lineHeight: 30 },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  formCard: { gap: 12 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.text,
    textAlign: 'right',
  },
  answersList: { gap: 8 },
  answerCard: { gap: 4 },
  answerName: { fontFamily: FONTS.bold, fontSize: 13, color: COLORS.muted, textAlign: 'right' },
  answerText: { fontFamily: FONTS.extraBold, fontSize: 18, color: COLORS.text, textAlign: 'right' },
});
