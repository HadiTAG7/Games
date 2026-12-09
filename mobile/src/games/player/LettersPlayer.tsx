import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, TeamScoreboard, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { teamLabel } from '../../lib/format';
import { haptics } from '../../lib/haptics';
import { PlayerGameProps } from './Top10Player';

export function LettersBoardView({
  board,
  currentCell,
  onPick,
}: {
  board: Array<{ letter: string; owner?: 'red' | 'blue' | null }>;
  currentCell?: number | null;
  onPick?: (idx: number) => void;
}) {
  return (
    <View style={styles.board}>
      {(board ?? []).map((cell, idx) => {
        const bg =
          cell.owner === 'red'
            ? COLORS.red
            : cell.owner === 'blue'
              ? COLORS.blue
              : currentCell === idx
                ? COLORS.accent
                : 'rgba(255,255,255,0.1)';
        const ink = currentCell === idx && !cell.owner ? COLORS.accentInk : '#fff';
        const canTap = Boolean(onPick && !cell.owner);
        return (
          <Pressable
            key={idx}
            disabled={!canTap}
            onPress={() => {
              haptics.light();
              onPick?.(idx);
            }}
            style={[styles.cell, { backgroundColor: bg }]}
          >
            <Text style={[styles.cellLetter, { color: ink }]}>{cell.letter}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function LastEventBanner({ ev, names }: { ev: any; names: any }) {
  if (!ev) return null;
  const who = ev.playerName || teamLabel(ev.team, names);
  if (ev.kind === 'correct') {
    return (
      <Banner
        kind="good"
        text={`${who} كتب «${ev.typed}» — صح! أخذ حرف (${ev.letter})`}
      />
    );
  }
  if (ev.kind === 'timeout') {
    return <Banner kind="bad" text={`انتهى وقت ${who}!`} />;
  }
  return <Banner kind="bad" text={`${who} كتب «${ev.typed}» — غلط!`} />;
}

export function LettersPlayer({ state, emit, toast }: PlayerGameProps) {
  const { me, phase, current } = state;
  const team = me.team as 'red' | 'blue' | null;
  const names = state.settings?.teamNames;
  const auto = state.settings?.judge === 'auto';
  const [buzzedStep, setBuzzedStep] = useState<number | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setAnswerText('');
  }, [state.step, phase]);

  const pressBuzzer = async () => {
    if (buzzedStep === state.step) return;
    setBuzzedStep(state.step);
    haptics.heavy();
    const res = await emit('player:buzz', {});
    if (!res.ok) toast(res.error || 'خطأ');
  };

  const sendAnswer = async () => {
    const trimmed = answerText.trim();
    if (!trimmed) {
      toast('اكتب إجابتك أول');
      return;
    }
    setSending(true);
    const res = await emit('player:hr-answer', { text: trimmed });
    setSending(false);
    if (!res.ok) {
      haptics.error();
      toast(res.error || 'تعذّر الإرسال');
    } else if (res.correct) {
      haptics.success();
    } else {
      haptics.error();
    }
  };

  const playerAction = async (event: string, payload: Record<string, any> = {}) => {
    const res = await emit(event, payload);
    if (!res.ok) toast(res.error || 'خطأ');
  };

  if (phase === 'lobby') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Ionicons name="grid-outline" size={44} color="#f5b726" />
          <Text style={styles.h1}>أهلاً {me.name}</Text>
          {team ? (
            <Banner
              kind="info"
              text={`فريقك: ${teamLabel(team, names)} (${team === 'red' ? 'من اليمين لليسار ↔' : 'من فوق لتحت ↕'})`}
            />
          ) : null}
          {auto ? <Banner kind="good" text="التحكيم آلي: تختارون الحرف وتكتبون الإجابة من جوالاتكم!" /> : null}
          <Text style={styles.muted}>انتظر المضيف يبدأ اللعبة…</Text>
        </Card>
      </View>
    );
  }

  if (phase === 'pick') {
    const mine = state.picker === team;
    return (
      <View style={styles.wrap}>
        <LastEventBanner ev={state.lastEvent} names={names} />
        <Banner
          kind={mine ? 'good' : 'info'}
          text={
            mine
              ? auto
                ? 'دوركم! اضغطوا الحرف اللي تبونه من اللوحة'
                : 'دوركم! اختاروا حرف وقولوه للمضيف'
              : `دور ${teamLabel(state.picker, names)} يختار حرف`
          }
        />
        <LettersBoardView
          board={state.board}
          onPick={auto && mine ? (cell) => playerAction('player:hr-pick', { cell }) : undefined}
        />
        <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
      </View>
    );
  }

  if (phase === 'question' || phase === 'answer' || phase === 'missed') {
    const locked = team ? current?.locked?.includes(team) : true;
    const isBuzzer = current?.buzz?.playerId === me.id;
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <View style={styles.letterBadge}>
            <Text style={styles.letterText}>{current?.letter}</Text>
          </View>
          <Text style={styles.question}>{current?.question}</Text>
        </Card>

        <LastEventBanner ev={state.lastEvent} names={names} />

        {phase === 'question' ? (
          locked ? (
            <Banner kind="bad" text="فريقكم جاوب غلط، الفرصة للفريق الثاني" />
          ) : (
            <Pressable
              onPressIn={pressBuzzer}
              style={({ pressed }) => [
                styles.buzzer,
                {
                  backgroundColor: team === 'blue' ? COLORS.blue : COLORS.red,
                  transform: [{ scale: pressed ? 0.95 : 1 }],
                },
              ]}
            >
              <Ionicons name="notifications" size={42} color="#fff" />
              <Text style={styles.buzzerText}>اضغط!</Text>
            </Pressable>
          )
        ) : phase === 'answer' ? (
          <View style={styles.wrap}>
            <Banner
              kind={isBuzzer ? 'good' : 'info'}
              text={
                isBuzzer
                  ? auto
                    ? `أنت ضغطت أول! اكتب جوابك بحرف (${current?.letter})`
                    : 'أنت ضغطت أول! جاوب بصوت عالي'
                  : `${current?.buzz?.name || teamLabel(current?.buzz?.team, names)} ضغط أول!${auto ? ' ويكتب جوابه…' : ''}`
              }
            />
            <TimerBadge endsAt={current?.buzz?.endsAt} />
            {auto && isBuzzer ? (
              <Card style={styles.formCard}>
                <TextInput
                  style={styles.input}
                  value={answerText}
                  onChangeText={setAnswerText}
                  placeholder={`اكتب جواب يبدأ بحرف ${current?.letter}…`}
                  placeholderTextColor={COLORS.muted}
                  maxLength={80}
                  autoFocus
                  returnKeyType="send"
                  onSubmitEditing={sendAnswer}
                />
                <Button
                  title="أرسل الجواب"
                  variant="primary"
                  size="lg"
                  disabled={sending}
                  onPress={sendAnswer}
                />
              </Card>
            ) : null}
          </View>
        ) : (
          <View style={styles.wrap}>
            <Banner kind="neutral" text="الفريقين غلطوا" />
            {current?.answer ? (
              <Card style={styles.centerCard}>
                <Text style={styles.muted}>الجواب الصحيح</Text>
                <Text style={styles.h1}>{current.answer}</Text>
              </Card>
            ) : null}
            {auto && team ? (
              <View style={styles.rowGap}>
                <Button title="سؤال ثاني" variant="primary" onPress={() => playerAction('player:hr-new')} style={{ flex: 1 }} />
                <Button title="رجوع للحروف" variant="ghost" onPress={() => playerAction('player:hr-release')} style={{ flex: 1 }} />
              </View>
            ) : null}
          </View>
        )}

        <LettersBoardView board={state.board} currentCell={current?.cell} />
        <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
      </View>
    );
  }

  if (phase === 'roundOver') {
    const won = state.result?.winner === team;
    return (
      <View style={styles.wrap}>
        <Banner
          kind={won ? 'good' : 'bad'}
          text={won ? 'فريقكم وصّل وكسب الجولة!' : `فاز ${teamLabel(state.result?.winner, names)} بالجولة`}
        />
        <LastEventBanner ev={state.lastEvent} names={names} />
        <LettersBoardView board={state.board} />
        <TeamScoreboard score={state.score} teamNames={names} myTeam={team} />
        {auto && team ? (
          <Button
            title={state.matchWinner ? 'النتيجة النهائية' : 'الجولة الجاية'}
            variant="primary"
            size="lg"
            onPress={() => playerAction('player:hr-next')}
          />
        ) : null}
      </View>
    );
  }

  const winner = state.matchWinner;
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
  rowGap: { flexDirection: 'row', gap: 8 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 24, color: COLORS.text, textAlign: 'center' },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  question: { fontFamily: FONTS.extraBold, fontSize: 20, color: COLORS.text, textAlign: 'center', lineHeight: 30 },
  letterBadge: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterText: { fontFamily: FONTS.extraBold, fontSize: 30, color: COLORS.accentInk },
  buzzer: {
    height: 150,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  buzzerText: { fontFamily: FONTS.extraBold, fontSize: 28, color: '#fff' },
  formCard: { gap: 10 },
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
  board: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
  },
  cell: {
    width: '18%',
    aspectRatio: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellLetter: { fontFamily: FONTS.extraBold, fontSize: 20 },
});
