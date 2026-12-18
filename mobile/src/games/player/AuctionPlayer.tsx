import React, { useEffect, useState } from 'react';
import { TextInput } from 'react-native';
import { AppText, Button, Card, Pill, StandingsList, TimerBadge } from '../../components/UI';
import { COLORS } from '../../theme';
import { EmitFn } from '../../types';

interface Props {
  state: any;
  emit: EmitFn;
  toast: (msg: string, kind?: 'ok' | 'error') => void;
}

export function AuctionPlayer({ state, emit, toast }: Props) {
  const { round, phase, me, step } = state;
  const [bid, setBid] = useState('');
  useEffect(() => { setBid(''); }, [state.code, state.roundNumber, phase]);
  const value = Number(bid.replace(/[٠-٩]/g, n => String('٠١٢٣٤٥٦٧٨٩'.indexOf(n))));
  const send = async (action: string, choice: number | boolean) => {
    const res = await emit('player:party-action', { game: 'auction', action, value: choice, step });
    if (!res.ok) toast(res.error || 'تعذّر إرسال اختيارك');
  };

  if (phase === 'lobby') return <Card style={{ gap: 10 }}>
    <AppText weight="extraBold">المزاد</AppText>
    <AppText>زايد سرّاً على عدد إجاباتك في ٣٠ ثانية، وتقدر تعدّل رقمك لين ينقفل المزاد. أعلى رقم يفوز، وعند التعادل يفوز أول من ثبّت الرقم. تكسب أو تخسر قيمة مزايدتك × ١٠٠. التوقّع الصحيح بـ١٠٠ نقطة.</AppText>
  </Card>;
  if (phase === 'final') return <Card style={{ gap: 10 }}>
    <AppText weight="extraBold">{state.isWinner ? 'فزت بالمزاد!' : 'انتهى المزاد'}</AppText>
    <AppText>ترتيبك {me.rank} · نقاطك {me.score}</AppText>
    <StandingsList rows={state.standings} highlightId={me.id} showGain={false} />
  </Card>;
  if (!me.inRound) return <Card><AppText>تدخل المزاد من الجولة الجاية</AppText></Card>;

  return <Card style={{ gap: 12 }}>
    <Pill text={`الجولة ${state.roundNumber} من ${state.totalRounds}`} />
    <AppText weight="extraBold" style={{ fontSize: 26 }}>{round.category}</AppText>
    {phase === 'bidding' && <>
      {round.myBid !== null ? <>
        <Pill text={`مزايدتك السرّية ${round.myBid}`} />
        <AppText>تقدر تعدّل لين ينقفل المزاد. عند التعادل يفوز أول من ثبّت الرقم، فلو غيّرت رقمك يُحسب وقت التعديل.</AppText>
      </> : <AppText>كم إجابة مختلفة تقدر تذكر في ٣٠ ثانية؟ عند التعادل يفوز أول من ثبّت الرقم.</AppText>}
      <TextInput accessibilityLabel="مزايدتك السرّية" keyboardType="number-pad" maxLength={2}
        placeholder={`من 1 إلى ${state.rules.maxBid}`} placeholderTextColor={COLORS.muted} value={bid} onChangeText={setBid}
        style={{ color: COLORS.text, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 12, textAlign: 'center', fontSize: 22 }} />
      <Button title={round.myBid !== null ? 'عدّل مزايدتي' : 'ثبّت مزايدتي السرّية'} variant="primary"
        disabled={!Number.isInteger(value) || value < 1 || value > state.rules.maxBid || value === round.myBid}
        onPress={() => send('bid', value)} />
    </>}
    {phase === 'predicting' ? <>
      <AppText weight="bold">{round.bidder.name} عليه يذكر {round.target}</AppText>
      {round.tied ? <AppText>تعادل أعلى رقم وفاز أسرع مزايد</AppText> : null}
      {me.isBidder ? <AppText>أنت صاحب المزاد! جهّز إجاباتك وانتظر إشارة البداية.</AppText> :
        round.myPrediction !== null ? <AppText>ثبّتّ توقعك · {round.myPrediction ? 'يقدر' : 'ما يقدر'}</AppText> : <>
          <AppText>تتوقع يقدر يوصل للعدد؟</AppText>
          <Button title="يقدر" variant="primary" onPress={() => send('predict', true)} />
          <Button title="ما يقدر" onPress={() => send('predict', false)} />
        </>}
    </> : null}
    {phase === 'challenge' ? <>
      <TimerBadge endsAt={round.endsAt} />
      <AppText weight="extraBold">{round.count} من {round.target}</AppText>
      <AppText>{me.isBidder ? 'دورك! عدّد بصوتك والمضيف يحسب إجاباتك المختلفة.' : round.bidder.name + ' يعدّد الحين'}</AppText>
    </> : null}
    {phase === 'reveal' ? <>
      <AppText weight="bold">{round.success === null ? 'جولة بدون نقاط' : round.success ? 'نجح التحدّي!' : 'ما اكتمل العدد'}</AppText>
      {round.reviewed ? <AppText>تعدّل العدّ بعد مراجعة الفار</AppText> : null}
      {round.success !== null ? <AppText>{round.bidder.name} ذكر {round.count} من {round.target} · تغيّر رصيدك بـ{me.gained} نقاط</AppText> : null}
      <StandingsList rows={state.standings} highlightId={me.id} />
    </> : null}
  </Card>;
}
