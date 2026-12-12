import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { GameMeta } from '../config';
import { COLORS, FONTS } from '../theme';
import { RoomText as Text, useMajlis } from './Majlis';

export function RoomHeader({ game, serverUrl, code, label, children }: {
  game?: GameMeta | null;
  serverUrl: string;
  code?: string;
  label: string;
  children: React.ReactNode;
}) {
  const { contrast } = useMajlis();
  return (
    <View style={[styles.header, { backgroundColor: contrast ? '#090a0e' : game?.card || '#211a3b' }]}>
      <View style={styles.content}>
        <View style={styles.identity}>
          {game && <Image source={{ uri: serverUrl.replace(/\/+$/, '') + '/covers/' + game.id + '.webp' }}
            style={styles.cover} accessible={false} />}
          <View style={styles.details}>
            <Text style={styles.title}>{game?.name || 'ألعاب الشلة'}</Text>
            <Text style={[styles.label, { color: contrast ? '#fff' : game?.accent || COLORS.accent }]}>
              {code ? label + ' · غرفة ' + code : label}
            </Text>
          </View>
        </View>
        <View style={styles.actions}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { borderBottomWidth: 1, borderColor: COLORS.border },
  content: { width: '100%', maxWidth: 880, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 10,
    flexDirection: 'row-reverse', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  identity: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, flexGrow: 1, flexBasis: 165 },
  cover: { width: 42, height: 42, borderRadius: 13 },
  details: { flex: 1 },
  title: { fontFamily: FONTS.extraBold, fontSize: 19, textAlign: 'right', color: COLORS.text },
  label: { fontFamily: FONTS.bold, fontSize: 14, textAlign: 'right' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, maxWidth: '100%' },
});
