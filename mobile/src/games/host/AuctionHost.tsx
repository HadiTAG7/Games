import React from 'react';
import { Alert, View } from 'react-native';
import { AppText, Button, Card, Pill, StandingsList, TimerBadge } from '../../components/UI';
import { HostGameProps } from './HostLobby';

export function AuctionHost({ state, act }: HostGameProps) {
  const { round, phase, step, standings } = state;
  const send = (action: string) => act('host:party-action', { game: 'auction', action, step });
  const confirm = (question: string, action: string) => Alert.alert(question, undefined, [
    { text: 'رجوع', style: 'cancel' }, { text: 'تأكيد', onPress: () => send(action) },
  ]);

  if (phase === 'final') {
    const winners = standings.filter((row: { rank: number; score: number }) => row.rank === 1 && row.score > 0);
    return <Card style={{ gap: 12 }}>
      <AppText weight="extraBold">{winners.length ? winners.map((row: { name: string }) => row.name).join(' و') + ' في المركز الأول' : 'انتهى المزاد بدون نقاط'}</AppText>
      <StandingsList rows={standings} showGain={false} />
      <Button title="العبوا مرة ثانية" variant="primary" onPress={() => act('host:restart')} />
    </Card>;
  }
  if (!round) return null;

  return <View style={{ gap: 12 }}>
    <Card style={{ gap: 12 }}>
      <Pill text={`الجولة ${state.roundNumber} من ${state.totalRounds}`} />
      <AppText weight="extraBold" style={{ fontSize: 26 }}>{round.category}</AppText>
      {phase === 'bidding' ? <>
        <AppText>كل لاعب يرسل سرّاً كم إجابة يقدر يذكر في 30 ثانية. عند التعادل يفوز أول من ثبّت الرقم.</AppText>
        <Pill text={`وصلت ${round.bidCount} من ${round.playerCount} مزايدات`} />
        <Button title="اقفل المزاد واكشف أعلى رقم" variant="primary" disabled={!round.bidCount} onPress={() => send('close')} />
      </> : null}
      {phase === 'predicting' ? <>
        <AppText weight="bold">{round.bidder.name} يتحدّى بـ {round.target}</AppText>
        {round.tied ? <AppText>تعادل أعلى رقم وفاز أسرع مزايد</AppText> : null}
        <Pill text={`وصل ${round.predictionCount} من ${round.predictorCount} توقعات`} />
        <Button title="ابدأ الـ30 ثانية" variant="primary" onPress={() =>
          round.predictionCount < round.predictorCount ? confirm('باقي توقعات. تبدأ التحدي وتقفل التوقعات؟', 'go') : send('go')} />
      </> : null}
      {['bidding', 'predicting'].includes(phase) ? <Button title="تخطّ الجولة" variant="ghost"
        onPress={() => confirm('تتخطى الجولة بدون نقاط؟', 'void')} /> : null}
      {phase === 'challenge' ? <>
        <TimerBadge endsAt={round.endsAt} />
        <AppText weight="bold">{round.bidder.name} ذكر {round.count} من {round.target}</AppText>
        <AppText>احسب كل إجابة صحيحة ومختلفة مرة واحدة.</AppText>
        <Button title="إجابة صحيحة" size="lg" variant="good" onPress={() => send('correct')} />
        <Button title="تراجع عن آخر إجابة" disabled={!round.count} onPress={() => send('undo')} />
        <Button title="استسلم اللاعب" variant="ghost" onPress={() => confirm('تحسب المحاولة غير ناجحة؟', 'give-up')} />
      </> : null}
      {phase === 'reveal' ? <>
        <AppText weight="bold">{round.success === null ? 'جولة بدون نقاط' : round.success ? 'وفّى بالمزايدة!' : 'ما لحق على العدد'}</AppText>
        {round.success !== null ? <>
          <AppText>{round.bidder.name} ذكر {round.count} من {round.target}</AppText>
          {round.reviewed ? <AppText>تعدّل العدّ بعد مراجعة الفار</AppText> : null}
          {round.predictions.map((p: { name: string; value: boolean; points: number }) =>
            <AppText key={p.name}>{p.name} · {p.value ? 'يقدر' : 'ما يقدر'} · +{p.points}</AppText>)}
        </> : null}
        <StandingsList rows={standings} />
        {round.success !== null ? <>
          <AppText>مراجعة الفار: صحّح العدّ والنتيجة تتعدّل</AppText>
          <Button title="− احذف إجابة" disabled={!round.count} onPress={() => send('review-remove')} />
          <Button title="+ أضف إجابة" disabled={round.count >= round.target} onPress={() => send('review-add')} />
        </> : null}
        <Button title={state.roundNumber >= state.totalRounds ? 'النتيجة النهائية' : 'الجولة الجاية'}
          variant="primary" onPress={() => act('host:next', { step })} />
      </> : null}
    </Card>
  </View>;
}
