import React from 'react';
import { View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Button } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { FazaaProgress } from '../player/FazaaPlayer';
import type { HostGameProps } from './HostLobby';

export function FazaaHost({ state, act }: HostGameProps) {
  const { round: r, phase, step } = state;
  const playing = phase === 'playing';
  return (
    <View style={{ gap: 12 }}>
      <Text style={{ fontFamily: FONTS.extraBold, fontSize: 26, color: COLORS.text, textAlign: 'center' }}>
        {playing ? 'جهّزوا العزيمة' : phase === 'final' ? `جهّزتوا ${state.wins} من ${state.totalRounds} عزايم` : r.resultText}
      </Text>
      <FazaaProgress state={state} />
      {playing ? (
        <Button title={r.hostPaused ? 'كمّل الوقت' : 'وقّف الوقت'} variant="primary" size="lg"
          onPress={() => act('host:party-action', { game: 'fazaa', action: r.hostPaused ? 'resume' : 'pause', step })} />
      ) : phase === 'final' ? (
        <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
      ) : (
        <Button title={state.roundNumber === state.totalRounds ? 'النتيجة النهائية' : 'العزيمة الجاية'}
          variant="primary" size="lg" onPress={() => act('host:next', { step })} />
      )}
    </View>
  );
}
