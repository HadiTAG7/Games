import React from 'react';
import { Alert, View } from 'react-native';
import { Button } from '../../components/UI';
import { DallalRound } from '../player/DallalPlayer';
import type { HostGameProps } from './HostLobby';

export function DallalHost({ state, act, serverUrl }: HostGameProps) {
  const send = (action: string, fields = {}) => act('host:party-action', { game: 'dallal', action, step: state.step, ...fields });
  const end = () => Alert.alert('إنهاء اللعبة؟', 'تعتمد النتيجة على الجولات المكتملة.', [
    { text: 'نكمل اللعب', style: 'cancel' },
    { text: 'إنهاء', onPress: () => act('host:end', {}) },
  ]);
  return <View style={{ gap: 12 }}>
    <DallalRound serverUrl={serverUrl} state={state} pick={id => send('pick', { id })} move={(id, direction) => send('move', { id, direction })} submit={() => send('submit')} />
    {state.phase === 'reveal' && <Button title={state.roundNumber === state.totalRounds ? 'النتيجة النهائية' : 'الجولة الجاية'}
      variant="primary" onPress={() => act('host:next', { step: state.step })} />}
    {state.phase === 'final'
      ? <Button title="العبوا من جديد" variant="primary" onPress={() => act('host:restart', {})} />
      : <Button title="إنهاء اللعبة" variant="ghost" onPress={end} />}
  </View>;
}
