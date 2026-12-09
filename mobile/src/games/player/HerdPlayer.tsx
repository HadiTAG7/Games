import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, Pill, StandingsList, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { haptics } from '../../lib/haptics';
import { PlayerGameProps } from './Top10Player';

const MODE_LABELS: Record<string, { name: string; goal: string }> = {
  same: { name: 'مع القطيع', goal: 'جاوب نفس جواب الأغلبية' },
  different: { name: 'عكس القطيع', goal: 'جاوب جواب صحيح ما أحد غيرك يقوله' },
};

export function HerdPlayer({ state, emit, socket, toast }: PlayerGameProps) {
  const [bet, setBet] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state.phase === 'question') {
      setBet(null);
      setText('');
      setEditing(false);
    }
  }, [state.phase, state.roundNumber]);

  useEffect(() => {
    if (state.phase !== 'question') return;
    if (state.myAnswer && !editing) return;
    const t = setTimeout(() => {
      socket?.emit('player:draft', { value: bet, text });
    }, 250);
    return () => clearTimeout(t);
  }, [bet, text, state.phase, state.myAnswer, editing, socket]);

  const mode = MODE_LABELS[state.mode] ?? MODE_LABELS.same;
  const me = state.me;

  const submitAnswer = async () => {
    if (!bet || !text.trim() || busy) return;
    setBusy(true);
    const res = await emit('player:answer', { value: bet, text: text.trim() });
    setBusy(false);
    if (!res.ok) {
      haptics.error();
      toast(res.error || 'تعذّر إرسال الجواب');
    } else {
      haptics.success();
      setEditing(false);
    }
  };

  if (state.phase === 'lobby') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Ionicons name="people-outline" size={44} color="#4cd964" />
          <Text style={styles.h1}>أهلاً {me.name}</Text>
          <Text style={styles.muted}>انتظر المضيف يبدأ اللعبة…</Text>
          <Pill text={`عدد اللاعبين: ${state.playerCount}`} icon="people-outline" />
          <Pill text={`${mode.name}: ${mode.goal}`} color="#4cd964" />
        </Card>
      </View>
    );
  }

  if (state.phase === 'question') {
    if (state.myAnswer && !editing) {
      return (
        <View style={styles.wrap}>
          <TimerBadge endsAt={state.endsAt} />
          <Text style={styles.question}>{state.question}</Text>
          <Card style={styles.centerCard}>
            <Ionicons name="checkmark-circle" size={46} color={COLORS.good} />
            <Text style={styles.muted}>وصل جوابك</Text>
            <Text style={styles.h1}>{state.myAnswer.text}</Text>
            <Pill text={`راهنت بـ ${state.myAnswer.value}`} color={COLORS.accent} />
            <Button
              title="تعديل"
              variant="ghost"
              onPress={() => {
                setBet(state.myAnswer.value);
                setText(state.myAnswer.text);
                setEditing(true);
              }}
            />
          </Card>
          <Text style={styles.muted}>جاوب {state.answeredCount} من {state.playerCount}</Text>
        </View>
      );
    }

    const used = new Set<number>(me.used ?? []);
    const bets = Array.from({ length: state.maxBet || 15 }, (_, i) => i + 1);
    const choices: string[] = state.choices ?? [];

    return (
      <View style={styles.wrap}>
        <View style={styles.rowBetween}>
          <Pill text={mode.name} color="#4cd964" />
          <TimerBadge endsAt={state.endsAt} />
        </View>
        {state.category ? <Pill text={state.category.name} /> : null}
        {state.reading ? (
          <Card>
            <Text style={styles.reading}>{state.reading.text}</Text>
            {state.reading.source ? <Text style={styles.muted}>{state.reading.source}</Text> : null}
          </Card>
        ) : null}
        <Text style={styles.question}>{state.question}</Text>

        <Card>
          <Text style={styles.h2}>1. اختر رقم الرهان (باقي {bets.length - used.size})</Text>
          <View style={styles.betsGrid}>
            {bets.map((n) => {
              const isUsed = used.has(n);
              const picked = bet === n;
              return (
                <Pressable
                  key={n}
                  disabled={isUsed}
                  onPress={() => {
                    haptics.light();
                    setBet(n);
                  }}
                  style={[
                    styles.betBtn,
                    isUsed ? styles.betUsed : null,
                    picked ? styles.betPicked : null,
                  ]}
                >
                  <Text style={[styles.betText, picked ? { color: COLORS.accentInk } : null]}>{n}</Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card>
          <Text style={styles.h2}>2. {mode.goal}</Text>
          {choices.length > 0 && choices.length <= 24 ? (
            <View style={styles.choicesWrap}>
              {choices.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => {
                    haptics.light();
                    setText(c);
                  }}
                  style={[styles.choiceChip, text === c ? styles.choicePicked : null]}
                >
                  <Text style={[styles.choiceText, text === c ? { color: COLORS.accentInk } : null]}>{c}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder="اكتب جوابك…"
            placeholderTextColor={COLORS.muted}
            maxLength={40}
            returnKeyType="send"
            onSubmitEditing={submitAnswer}
          />
          <Button
            title={editing ? 'حدّث جوابي' : 'أرسل'}
            variant="primary"
            size="lg"
            accent="#4cd964"
            disabled={!bet || !text.trim() || busy}
            onPress={submitAnswer}
          />
          {editing ? (
            <Button title="إلغاء التعديل" variant="ghost" onPress={() => setEditing(false)} />
          ) : null}
        </Card>
        <Text style={styles.muted}>جاوب {state.answeredCount} من {state.playerCount}</Text>
      </View>
    );
  }

  if (state.phase === 'reveal') {
    const vote = state.vote;
    if (vote) {
      return (
        <View style={styles.wrap}>
          <Text style={styles.h1}>تصويت على جواب</Text>
          <Text style={styles.muted}>{state.question}</Text>
          <Card style={styles.centerCard}>
            <Text style={styles.question}>{vote.text}</Text>
          </Card>
          {vote.status === 'tie' ? (
            <Banner text="تعادل! المضيف بيقرر…" kind="info" />
          ) : vote.isAuthor ? (
            <Banner text="هذا جوابك، الباقين يصوّتون عليه" kind="neutral" />
          ) : !vote.canVote ? (
            <Banner text="فيه تصويت على هالجواب، انتظر…" kind="neutral" />
          ) : (
            <View style={styles.voteRow}>
              <Button
                title="صحيح، يُقبل"
                variant={vote.myVote === 'keep' ? 'good' : 'default'}
                size="lg"
                icon="checkmark-circle-outline"
                onPress={async () => {
                  const res = await emit('player:vote', { choice: 'keep' });
                  if (!res.ok) toast(res.error || 'خطأ');
                }}
                style={{ flex: 1 }}
              />
              <Button
                title="غلط، ينرفض"
                variant={vote.myVote === 'reject' ? 'danger' : 'default'}
                size="lg"
                icon="close-circle-outline"
                onPress={async () => {
                  const res = await emit('player:vote', { choice: 'reject' });
                  if (!res.ok) toast(res.error || 'خطأ');
                }}
                style={{ flex: 1 }}
              />
            </View>
          )}
          <Text style={styles.muted}>صوّت {vote.votedCount} من {vote.eligibleCount}</Text>
        </View>
      );
    }

    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Ionicons name="eye-outline" size={40} color={COLORS.accent} />
          <Text style={styles.h2}>المضيف يراجع الأجوبة…</Text>
          <Text style={styles.question}>{state.question}</Text>
          {state.myAnswer ? (
            <Pill text={`جوابك: ${state.myAnswer.text} · رهان ${state.myAnswer.value}`} />
          ) : (
            <Text style={styles.muted}>ما لحقت تجاوب هالمرة</Text>
          )}
        </Card>
      </View>
    );
  }

  if (state.phase === 'results') {
    const last = state.last;
    const winners = (state.groups ?? []).filter((g: any) => g.winner).map((g: any) => g.text);
    return (
      <View style={styles.wrap}>
        {last ? (
          <Banner
            kind={last.won ? 'good' : 'bad'}
            text={
              !last.answered
                ? `ما جاوبت هالمرة${last.value ? ` (انحرق ${last.value})` : ''}`
                : last.won
                  ? `فزت! +${last.gained} نقطة`
                  : `راحت عليك الـ ${last.value}${last.rejected ? ' (انرفض الجواب)' : ''}`
            }
          />
        ) : null}
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>{winners.length ? `الجواب الفائز: ${winners.join(' / ')}` : 'ما فيه فائز هالمرة'}</Text>
          {!state.practice ? (
            <Text style={styles.h2}>مجموعك: {me.score} · ترتيبك: #{me.rank}</Text>
          ) : null}
        </Card>
        {!state.practice ? <StandingsList rows={state.standings} highlightId={me.id} /> : null}
        <Text style={styles.muted}>
          {state.isLastRound ? 'انتظر النتيجة النهائية…' : 'انتظر السؤال الجاي…'}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Card style={styles.centerCard}>
        <Ionicons name={state.isWinner ? 'trophy' : 'game-controller-outline'} size={52} color={COLORS.accent} />
        <Text style={styles.h1}>{state.isWinner ? 'أنت الفائز!' : 'انتهت اللعبة'}</Text>
        {!state.isWinner && state.winners?.length ? (
          <Text style={styles.h2}>الفائز: {state.winners.join(' و ')}</Text>
        ) : null}
        <Text style={styles.muted}>مجموعك: {me.score} · ترتيبك: #{me.rank}</Text>
      </Card>
      <StandingsList rows={state.standings} highlightId={me.id} showGain={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  centerCard: { alignItems: 'center', gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 24, color: COLORS.text, textAlign: 'center' },
  h2: { fontFamily: FONTS.bold, fontSize: 16, color: COLORS.text },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  reading: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.text, lineHeight: 24 },
  question: { fontFamily: FONTS.extraBold, fontSize: 20, color: COLORS.text, textAlign: 'center', lineHeight: 30 },
  betsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  betBtn: {
    width: 48,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  betUsed: { opacity: 0.25 },
  betPicked: { backgroundColor: '#4cd964', borderColor: '#4cd964' },
  betText: { fontFamily: FONTS.extraBold, fontSize: 16, color: COLORS.text },
  choicesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choiceChip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.09)',
  },
  choicePicked: { backgroundColor: '#4cd964' },
  choiceText: { fontFamily: FONTS.bold, fontSize: 14, color: COLORS.text },
  input: {
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#fff',
    fontFamily: FONTS.medium,
    fontSize: 16,
    textAlign: 'right',
  },
  voteRow: { flexDirection: 'row', gap: 10 },
});
