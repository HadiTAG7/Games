import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Banner, Button, Card, Pill, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import type { PlayerGameProps } from './Top10Player';

type Pot = { id: string; color: string; name: string; symbol: string; image?: string };
type Move = (id: string, direction: number) => void;

function PotRow({ pots, move, paused, serverUrl }: { serverUrl: string; pots: Pot[]; move?: Move; paused?: boolean }) {
  return <View style={styles.list}>{pots.map((pot, i) => (
    <View key={pot.id} style={[styles.slot, { borderStartColor: pot.color }]}>
      {pot.image && <Image source={{ uri: serverUrl.replace(/\/$/, '') + pot.image }} style={{ width: 44, height: 44, borderRadius: 8 }} />}
      <Text style={styles.index}>{i + 1}</Text>
      <Text style={[styles.name, { color: pot.color }]}>{pot.symbol} {pot.name}</Text>
      {move && <>
        <Button title="قدّم" size="sm" disabled={paused || i === 0} onPress={() => move(pot.id, -1)} />
        <Button title="أخّر" size="sm" disabled={paused || i === pots.length - 1} onPress={() => move(pot.id, 1)} />
      </>}
    </View>
  ))}</View>;
}

export function DallalRound({ state, move, pick, agree, submit, serverUrl }: {
  state: any; serverUrl: string; move: Move; pick: (id: string) => void; agree?: (value: boolean) => void; submit: () => void;
}) {
  const { round, phase, me } = state;
  if (state.race) {
    if (phase !== 'final' && me?.lockedUntil) return <Card>
      <Text style={styles.heading}>الفريق {me.team} متوقف</Text>
      <Text style={styles.body}>الحل غلط. أوقفوا النقاش لين ينتهي الوقت.</Text>
      <TimerBadge endsAt={me.lockedUntil} />
    </Card>;
    if (!round) return <Card>
      <Text style={styles.heading}>{state.race.winner ? `فاز الفريق ${state.race.winner}!` : 'سباق صفّ الدلال'}</Text>
      {state.race.winner && <Text style={styles.body}>أنهى الألغاز الخمسة في {(state.race.duration / 1000).toFixed(1)} ثانية</Text>}
      {state.race.teams.map((t: { name: string; members: string[]; solved: number; lockedUntil: number | null }) => <View key={t.name}>
        <Text style={styles.heading}>الفريق {t.name} · {t.solved} / {state.race.total}</Text>
        <Text style={styles.body}>{t.members.join('، ')}</Text>
        {t.lockedUntil ? <TimerBadge endsAt={t.lockedUntil} /> : null}
      </View>)}
    </Card>;
  }
  if (phase === 'lobby' && state.settings.mode === 'race') return <Card><Text style={styles.body}>بانتظار البداية. أول فريق يحل الألغاز الخمسة يفوز.</Text></Card>;
  if (phase === 'lobby') return <Card><Text style={styles.heading}>حيّاك {me?.name}</Text>
    <Text style={styles.body}>إذا بدأ المضيف بتوصلك قرينتك هنا. اقرأها للشلة عشان تحلّون اللغز.</Text></Card>;
  if (phase === 'final') return <Card><Text style={styles.heading}>نتيجة الشلة</Text>
    <Text style={styles.body}>حلّيتوا {state.solved} من {state.completed} جولات مكتملة</Text></Card>;
  if (phase === 'reveal') return <View style={styles.list}>
    <Banner kind={round.won ? 'good' : 'bad'} text={round.won ? 'صح عليكم!' : 'راحت هالجولة'} />
    <Text style={styles.heading}>{round.prompt || 'الصف الصحيح'}</Text>
    {round.prompt ? <Text style={styles.body}>الجواب الصحيح: {round.solution[0].name}</Text> : <PotRow serverUrl={serverUrl} pots={round.solution} />}
    {!round.won && !round.prompt && <><Text style={styles.heading}>الصف اللي سلّمتوه</Text><PotRow serverUrl={serverUrl} pots={round.order} /></>}
    <Card><Text style={styles.heading}>قرائن الجولة</Text>
      {round.clues.map((c: string) => <Text key={c} style={styles.body}>{c}</Text>)}</Card>
  </View>;
  return <View style={styles.list}>
    {round.title && <Text style={styles.heading}>{round.title}</Text>}
    <Pill text={`جولة ${round.number} من ${round.total}`} />
    {agree && <Card><Text style={styles.heading}>قرينتك الخاصة</Text>
      {me.clues.map((c: string) => <Text key={c} style={styles.body}>{c}</Text>)}
      {me.clueImages?.map((p: Pot) => <View key={p.image}>
        <Image source={{ uri: serverUrl.replace(/\/$/, '') + p.image }} style={{ width: 96, height: 96, borderRadius: 10 }} />
        <Text style={styles.body}>{p.name}</Text></View>)}
    </Card>}
    <Text style={styles.heading}>{round.prompt || (me?.team ? `صفّ الفريق ${me.team}` : 'صفّ الشلة')}</Text>
    {round.prompt ? round.order.map((p: Pot) => <Button key={p.id} title={p.id === round.selected ? `✓ ${p.name}` : p.name}
      variant={p.id === round.selected ? 'primary' : 'default'} disabled={round.paused} onPress={() => pick(p.id)} />)
      : <PotRow serverUrl={serverUrl} pots={round.order} move={move} paused={round.paused} />}
    <Text style={styles.body}>{round.paused ? 'بانتظار لاعب ثانٍ يكمل الصف' : `وافق ${round.agreedCount} من ${round.activeCount}`}</Text>
    <Text style={styles.small}>أي تعديل يلغي الموافقات السابقة.</Text>
    {agree && <Button title={me.agreed ? 'تراجع عن موافقتي' : 'موافق على الحل'} variant={me.agreed ? 'default' : 'primary'}
      disabled={round.paused || (round.prompt && !round.selected)} onPress={() => agree(!me.agreed)} />}
    <Button title="سلّموا حل اللغز" variant="primary" disabled={!round.canSubmit} onPress={submit} />
  </View>;
}

export function DallalPlayer({ state, emit, toast, serverUrl }: PlayerGameProps) {
  const send = async (action: string, fields = {}) => {
    const res = await emit('player:party-action', { game: 'dallal', action, step: state.step, ...fields });
    if (!res.ok) toast(res.error || 'تعذّر تنفيذ الإجراء');
  };
  return <DallalRound serverUrl={serverUrl} state={state} pick={id => send('pick', { id })} move={(id, direction) => send('move', { id, direction })}
    agree={agree => send('agree', { agree })} submit={() => send('submit')} />;
}

const styles = StyleSheet.create({
  list: { gap: 9 },
  slot: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderRadius: 12, borderStartWidth: 4, backgroundColor: 'rgba(255,255,255,.07)' },
  index: { color: COLORS.muted, fontFamily: FONTS.bold, fontSize: 16 },
  name: { flex: 1, fontFamily: FONTS.bold, fontSize: 17, textAlign: 'right' },
  heading: { color: COLORS.text, fontFamily: FONTS.extraBold, fontSize: 22, textAlign: 'right' },
  body: { color: COLORS.text, fontFamily: FONTS.medium, fontSize: 17, textAlign: 'right', lineHeight: 28 },
  small: { color: COLORS.muted, fontFamily: FONTS.medium, fontSize: 14, textAlign: 'right' },
});
