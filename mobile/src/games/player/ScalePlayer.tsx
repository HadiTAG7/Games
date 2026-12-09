import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Banner, Button, Card, Pill, StandingsList, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { haptics } from '../../lib/haptics';
import { EmitFn } from '../../types';

const PRESETS = [5, 15, 25, 35, 50, 65, 75, 85, 95];

function SpectrumBar({
  left,
  right,
  target,
  needle,
  onSelect,
}: {
  left: string;
  right: string;
  target?: number | null;
  needle?: number | null;
  onSelect?: (val: number) => void;
}) {
  return (
    <View style={styles.specWrap}>
      <View style={styles.track}>
        {target !== null && target !== undefined ? (
          <>
            <View style={[styles.zone2, { left: `${Math.max(0, target - 16)}%`, width: `${Math.min(100, target + 16) - Math.max(0, target - 16)}%` }]} />
            <View style={[styles.zone3, { left: `${Math.max(0, target - 10)}%`, width: `${Math.min(100, target + 10) - Math.max(0, target - 10)}%` }]} />
            <View style={[styles.zone4, { left: `${Math.max(0, target - 4)}%`, width: `${Math.min(100, target + 4) - Math.max(0, target - 4)}%` }]} />
          </>
        ) : null}
        {needle !== null && needle !== undefined ? (
          <View style={[styles.needle, { left: `${Math.max(0, Math.min(100, needle))}%` }]} />
        ) : null}
      </View>
      <View style={styles.endsRow}>
        <Text style={styles.endText}>{left}</Text>
        <Text style={styles.endText}>{right}</Text>
      </View>
      {onSelect ? (
        <View style={styles.presetRow}>
          {PRESETS.map((v) => (
            <Pressable
              key={v}
              onPress={() => { haptics.light(); onSelect(v); }}
              style={[styles.presetBtn, needle === v ? styles.presetActive : null]}
            >
              <Text style={[styles.presetText, needle === v ? { color: COLORS.accentInk } : null]}>{v}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function ScalePlayer({
  state,
  session,
  emit,
  toast,
}: {
  state: any;
  session: { playerId: string; name: string };
  emit: EmitFn;
  toast: (msg: string, kind?: 'error' | 'ok') => void;
}) {
  const { phase, round, me } = state;
  const [clue, setClue] = useState('');
  const [val, setVal] = useState(50);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setClue('');
    setVal(round?.myGuess ?? 50);
  }, [state.step, phase]);

  if (phase === 'lobby') {
    return (
      <Card style={styles.center}>
        <Text style={styles.h2}>المقياس</Text>
        <Text style={styles.muted}>كل جولة واحد يكون المرشد ويعطي تلميح، والبقية يحرّكون المؤشر عشان يصيبون المنطقة الذهبية!</Text>
        <Pill text={`${state.playerCount} لاعبين في الغرفة`} />
      </Card>
    );
  }

  if (phase === 'final') {
    return (
      <Card style={styles.block}>
        <Text style={styles.h1}>{state.isWinner ? 'فزت!' : `المركز ${me.rank}`}</Text>
        <Text style={styles.muted}>نقاطك: {me.score}</Text>
        <StandingsList rows={state.standings} highlightId={session.playerId} showGain={false} />
      </Card>
    );
  }

  if (!me?.inRound) {
    return (
      <Card style={styles.center}>
        <Text style={styles.h2}>جولة شغّالة</Text>
        <Text style={styles.muted}>بتنضم تلقائياً من الجولة الجاية!</Text>
      </Card>
    );
  }

  if (phase === 'clue') {
    if (me.isPsychic) {
      const sendClue = async () => {
        if (!clue.trim()) return toast('اكتب تلميحك أول');
        setSending(true);
        const res = await emit('player:wl-clue', { clue: clue.trim() });
        setSending(false);
        if (!res.ok) toast(res.error || 'تعذّر الإرسال');
      };
      return (
        <Card style={styles.block}>
          <Banner kind="good" text="أنت المرشد هالجولة! لا توري أحد جوالك" />
          <SpectrumBar left={round.left} right={round.right} target={round.target} />
          <TextInput
            value={clue}
            onChangeText={setClue}
            maxLength={state.rules?.maxClueLength ?? 60}
            placeholder="اكتب تلميحك هنا…"
            placeholderTextColor={COLORS.muted}
            style={styles.input}
          />
          <Button title="أرسل التلميح" variant="primary" disabled={sending} onPress={sendClue} />
          <Button
            title="غيّر المقياس"
            variant="ghost"
            onPress={async () => {
              const res = await emit('player:wl-skip', { step: state.step });
              if (!res.ok) toast(res.error || 'تعذّر التغيير');
            }}
          />
        </Card>
      );
    }
    return (
      <Card style={styles.center}>
        <Text style={styles.h2}>{round.psychic.name} هو المرشد</Text>
        <Text style={styles.muted}>المقياس: «{round.left}» ↔ «{round.right}»</Text>
        <Text style={styles.muted}>انتظر تلميحه وبعدها حرّك مؤشرك!</Text>
      </Card>
    );
  }

  if (phase === 'guess') {
    if (me.isPsychic) {
      return (
        <Card style={styles.block}>
          <TimerBadge endsAt={round.endsAt} />
          <Text style={styles.h2}>تلميحك: «{round.clue}»</Text>
          <SpectrumBar left={round.left} right={round.right} target={round.target} />
          <Text style={styles.muted}>{round.guessedCount} من {round.guesserCount} ثبّتوا مؤشرهم…</Text>
        </Card>
      );
    }
    const locked = round.myGuess !== null && round.myGuess !== undefined;
    const sendGuess = async () => {
      setSending(true);
      const res = await emit('player:wl-guess', { value: val });
      setSending(false);
      if (!res.ok) toast(res.error || 'تعذّر الإرسال');
      else toast('انثبّت مؤشرك!', 'ok');
    };
    return (
      <Card style={styles.block}>
        <TimerBadge endsAt={round.endsAt} />
        <Text style={styles.h2}>تلميح {round.psychic.name}: «{round.clue}»</Text>
        {locked ? <Banner kind="good" text={`ثبّتّ مؤشرك عند ${round.myGuess}%`} /> : null}
        <SpectrumBar left={round.left} right={round.right} needle={val} onSelect={setVal} />
        <View style={styles.nudgeRow}>
          <Button size="sm" variant="ghost" title="-5" onPress={() => setVal((v) => Math.max(0, v - 5))} />
          <Pill text={`${val}%`} color={COLORS.accent} />
          <Button size="sm" variant="ghost" title="+5" onPress={() => setVal((v) => Math.min(100, v + 5))} />
        </View>
        <Button title={locked ? 'عدّل التثبيت' : 'ثبّت المؤشر'} variant="primary" disabled={sending} onPress={sendGuess} />
      </Card>
    );
  }

  if (phase === 'reveal') {
    const myEntry = round.result?.entries?.find((e: any) => e.id === me.id);
    const myPts = me.isPsychic ? round.result?.psychicPoints ?? 0 : myEntry?.points ?? 0;
    return (
      <Card style={styles.block}>
        <Banner kind={myPts >= 3 ? 'good' : myPts > 0 ? 'info' : 'bad'} text={myPts > 0 ? `كسبت +${myPts} نقاط!` : 'هالمرة بعيدة!'} />
        <SpectrumBar left={round.left} right={round.right} target={round.target} needle={myEntry?.value ?? null} />
        <StandingsList rows={state.standings} highlightId={session.playerId} />
      </Card>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 10 },
  block: { gap: 12 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 24, color: COLORS.text, textAlign: 'center' },
  h2: { fontFamily: FONTS.bold, fontSize: 19, color: COLORS.text, textAlign: 'center' },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  input: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    color: COLORS.text,
    fontFamily: FONTS.bold,
    fontSize: 17,
    textAlign: 'right',
  },
  specWrap: { gap: 8 },
  track: {
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
    position: 'relative',
  },
  zone2: { position: 'absolute', top: 0, bottom: 0, backgroundColor: '#38bdf8' },
  zone3: { position: 'absolute', top: 0, bottom: 0, backgroundColor: '#fb923c' },
  zone4: { position: 'absolute', top: 0, bottom: 0, backgroundColor: '#facc15' },
  needle: { position: 'absolute', top: 0, bottom: 0, width: 4, backgroundColor: '#f43f5e' },
  endsRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  endText: { fontFamily: FONTS.bold, fontSize: 14, color: COLORS.text },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  presetBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  presetActive: { backgroundColor: COLORS.accent },
  presetText: { fontFamily: FONTS.bold, fontSize: 13, color: COLORS.text },
  nudgeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 },
});
