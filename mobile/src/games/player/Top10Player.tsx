import React, { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, Pill, StandingsList, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { pointsText, T10_LIFELINES } from '../../lib/format';
import { haptics } from '../../lib/haptics';
import { EmitFn } from '../../types';

export interface PlayerGameProps {
  state: any;
  emit: EmitFn;
  socket: any;
  serverUrl: string;
  toast: (msg: string, kind?: 'error' | 'ok') => void;
}

export function Top10Player({ state, emit, toast }: PlayerGameProps) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const round = state.round;
  const me = state.me;
  const turnKey = `${state.roundNumber}:${round?.current?.id ?? ''}:${round?.revealedCount ?? 0}:${me?.strikes ?? 0}`;

  useEffect(() => {
    setText('');
  }, [turnKey]);

  const sendAnswer = async () => {
    const val = text.trim();
    if (!val || busy) return;
    setBusy(true);
    const res = await emit('player:t10-answer', { text: val });
    setBusy(false);
    if (!res.ok) {
      haptics.error();
      toast(res.error || 'تعذّر إرسال الإجابة');
    } else {
      haptics.medium();
      setText('');
    }
  };

  const useLifeline = async (name: string) => {
    const res = await emit('player:t10-lifeline', { name });
    if (!res.ok) toast(res.error || 'ما تقدر تستخدمها الحين');
    else haptics.success();
  };

  if (state.phase === 'lobby') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Ionicons name="hand-left-outline" size={42} color={COLORS.accent} />
          <Text style={styles.h1}>أهلاً {me.name}</Text>
          <Text style={styles.muted}>انتظر المضيف يبدأ اللعبة…</Text>
          <Pill text={`عدد اللاعبين: ${state.playerCount}`} icon="people-outline" />
          <Pill
            text={state.settings?.judge === 'host' ? 'تحكيم المضيف' : 'تحكيم تلقائي بالجوال'}
            icon={state.settings?.judge === 'host' ? 'mic-outline' : 'phone-portrait-outline'}
          />
        </Card>
        <Card>
          <Text style={styles.h2}>طريقة اللعب</Text>
          <Text style={styles.rule}>• قائمة من 10 إجابات مرتّبة بالعكس: #1 بـ 100 نقطة و#10 بـ 1000 نقطة!</Text>
          <Text style={styles.rule}>• فيها فخوخ تخصم 150 نقطة، و3 أخطاء تطلّعك من الجولة.</Text>
          <Text style={styles.rule}>• عندك 3 وسائل مساعدة مرة وحدة في القيم: تلميح، كشف فخ، ومضاعفة ×2.</Text>
        </Card>
      </View>
    );
  }

  if (state.phase === 'final') {
    const winners = state.standings.filter((r: any) => r.rank === 1);
    const isWinner = winners.some((r: any) => r.id === me.id);
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Ionicons name={isWinner ? 'trophy' : 'game-controller-outline'} size={52} color={COLORS.accent} />
          <Text style={styles.h1}>{isWinner ? 'أنت الفائز!' : 'انتهت اللعبة'}</Text>
          {!isWinner && winners.length ? (
            <Text style={styles.sub}>الفائز: {winners.map((w: any) => w.name).join(' و ')}</Text>
          ) : null}
          <Text style={styles.scoreBig}>{pointsText(me.score)} · #{me.rank ?? '—'}</Text>
        </Card>
        <StandingsList rows={state.standings} highlightId={me.id} showGain={false} />
      </View>
    );
  }

  const auto = state.settings?.judge === 'auto';
  const myTurn = me.isTurn && state.phase === 'playing';
  const ev = round?.lastEvent;

  return (
    <View style={styles.wrap}>
      <View style={styles.rowBetween}>
        <Pill text={round.category} color="#2fe0a0" />
        <Pill text={`${round.revealedCount}/10`} />
        {state.phase === 'playing' ? <TimerBadge endsAt={round.endsAt} /> : null}
      </View>

      <Text style={styles.question}>{round.q}</Text>

      {state.phase === 'playing' ? (
        !me.inRound ? (
          <Banner text="دخلت وسط الجولة، تلعب من الجولة الجاية" kind="neutral" />
        ) : me.out ? (
          <Banner text="خلصت محاولاتك الثلاث في هالجولة، انتظر الجولة الجاية" kind="bad" icon="close-circle-outline" />
        ) : myTurn ? (
          <Card style={[styles.myTurnCard, round.doubleActive ? { borderColor: COLORS.accent, borderWidth: 2 } : {}]}>
            <View style={styles.rowBetween}>
              <Text style={styles.turnTitle}>دورك الحين!</Text>
              {round.doubleActive ? <Pill text="مضاعفة ×2" color={COLORS.accent} icon="flash" /> : null}
            </View>
            {round.activeHint ? (
              <Banner
                kind="info"
                icon="bulb-outline"
                text={`تلميح سري (#${round.activeHint.rank} · ${round.activeHint.points} نقطة): ${round.activeHint.hint}`}
              />
            ) : null}
            {auto ? (
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={text}
                  onChangeText={setText}
                  placeholder="اكتب إجابتك من القائمة…"
                  placeholderTextColor={COLORS.muted}
                  maxLength={50}
                  returnKeyType="send"
                  onSubmitEditing={sendAnswer}
                />
                <Button title="أرسل" variant="primary" accent="#2fe0a0" onPress={sendAnswer} disabled={busy || !text.trim()} />
              </View>
            ) : (
              <Text style={styles.muted}>قل إجابتك بصوت عالي للمضيف!</Text>
            )}
            <View style={styles.lifelineRow}>
              {(state.rules?.lifelines ?? ['hint', 'trap', 'double']).map((id: string) => {
                const meta = T10_LIFELINES[id];
                const avail = me.lifelines?.includes(id);
                const disabled =
                  !avail ||
                  (id === 'trap' && round.hiddenTrapsCount === 0) ||
                  (id === 'double' && round.doubleActive) ||
                  (id === 'hint' && round.hintUsedThisTurn);
                return (
                  <Button
                    key={id}
                    size="sm"
                    title={meta?.name ?? id}
                    icon={(meta?.icon as any) || 'sparkles-outline'}
                    variant={id === 'double' && round.doubleActive ? 'primary' : 'default'}
                    disabled={disabled}
                    onPress={() => useLifeline(id)}
                    style={{ flex: 1 }}
                  />
                );
              })}
            </View>
          </Card>
        ) : (
          <Banner
            kind="info"
            icon="person-outline"
            text={`الدور على ${round.current?.name ?? '…'}${round.doubleActive ? ' (×2)' : ''}`}
          />
        )
      ) : null}

      {ev ? (
        <Banner
          kind={ev.kind === 'hit' ? 'good' : ev.kind === 'trap' || ev.kind === 'miss' || ev.kind === 'timeout' ? 'bad' : 'info'}
          text={
            ev.kind === 'hit'
              ? `${ev.playerName} جاب #${ev.rank}: «${ev.text}» (+${ev.points})`
              : ev.kind === 'trap'
                ? `${ev.playerName} طاح في فخ «${ev.text}» (−${ev.penalty})`
                : ev.kind === 'miss'
                  ? `${ev.playerName} أخطأ (${ev.strikes}/3)`
                  : ev.kind === 'timeout'
                    ? `خلص وقت ${ev.playerName}`
                    : `${ev.playerName} استخدم وسيلة مساعدة`
          }
        />
      ) : null}

      {/* Turn rail */}
      <View style={styles.rail}>
        {(round.order ?? []).map((p: any) => {
          const active = round.current?.id === p.id && state.phase === 'playing';
          return (
            <View key={p.id} style={[styles.railChip, active ? styles.railActive : null, p.out ? styles.railOut : null]}>
              <Text style={styles.railName}>{p.name}</Text>
              <Text style={styles.railMeta}>{p.score} · {'✕'.repeat(p.strikes)}</Text>
            </View>
          );
        })}
      </View>

      {/* Top 10 Board */}
      <View style={styles.board}>
        {(round.slots ?? []).map((slot: any) => (
          <View key={slot.rank} style={[styles.slot, slot.revealed ? styles.slotOpen : null]}>
            <Text style={styles.slotRank}>#{slot.rank}</Text>
            <Text style={styles.slotText} numberOfLines={1}>
              {slot.revealed ? slot.text : '• • • • •'}
            </Text>
            <Text style={styles.slotPts}>{slot.points}</Text>
          </View>
        ))}
      </View>

      {round.traps?.length ? (
        <Card>
          <Text style={styles.h2}>الفخوخ</Text>
          <View style={styles.trapsRow}>
            {round.traps.map((t: any, idx: number) => (
              <Pill
                key={idx}
                text={t.revealed ? t.text : `فخ ${idx + 1}`}
                color={t.revealed ? COLORS.bad : COLORS.muted}
                bg={t.revealed ? COLORS.badBg : 'rgba(255,255,255,0.06)'}
              />
            ))}
          </View>
        </Card>
      ) : null}

      {state.phase === 'roundOver' ? (
        <>
          <StandingsList rows={state.standings} highlightId={me.id} />
          <Text style={styles.hint}>
            {state.roundNumber >= state.totalRounds ? 'انتظر النتيجة النهائية…' : 'انتظر الجولة الجاية…'}
          </Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  centerCard: { alignItems: 'center', gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 24, color: COLORS.text, textAlign: 'center' },
  h2: { fontFamily: FONTS.bold, fontSize: 17, color: COLORS.text },
  sub: { fontFamily: FONTS.bold, fontSize: 16, color: COLORS.accent },
  scoreBig: { fontFamily: FONTS.extraBold, fontSize: 20, color: COLORS.good },
  muted: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.muted, textAlign: 'center' },
  rule: { fontFamily: FONTS.regular, fontSize: 14, color: COLORS.muted, lineHeight: 22 },
  question: { fontFamily: FONTS.extraBold, fontSize: 21, color: COLORS.text, textAlign: 'center', lineHeight: 32 },
  myTurnCard: { borderColor: '#2fe0a0', borderWidth: 1.5, backgroundColor: 'rgba(47,224,160,0.09)' },
  turnTitle: { fontFamily: FONTS.extraBold, fontSize: 18, color: '#2fe0a0' },
  inputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: '#fff',
    fontFamily: FONTS.medium,
    fontSize: 16,
    textAlign: 'right',
  },
  lifelineRow: { flexDirection: 'row', gap: 6 },
  rail: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  railChip: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  railActive: { borderColor: '#2fe0a0', backgroundColor: 'rgba(47,224,160,0.16)' },
  railOut: { opacity: 0.45 },
  railName: { fontFamily: FONTS.bold, fontSize: 13, color: COLORS.text },
  railMeta: { fontFamily: FONTS.regular, fontSize: 12, color: COLORS.muted },
  board: { gap: 6 },
  slot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  slotOpen: { backgroundColor: 'rgba(47,224,160,0.16)', borderColor: '#2fe0a0' },
  slotRank: { fontFamily: FONTS.extraBold, fontSize: 14, color: COLORS.accent, width: 32 },
  slotText: { flex: 1, fontFamily: FONTS.bold, fontSize: 15, color: COLORS.text, textAlign: 'right' },
  slotPts: { fontFamily: FONTS.extraBold, fontSize: 14, color: COLORS.good },
  trapsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
});
