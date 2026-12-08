import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Pill } from '../components/UI';
import { DEFAULT_SERVER_URL, GAME_CATALOG, GameId } from '../config';
import { COLORS, FONTS } from '../theme';
import { toLatinDigits } from '../lib/format';
import { haptics } from '../lib/haptics';

export function HomeScreen({
  onJoinRoom,
  onOpenScanner,
  onCreateHost,
  onOpenAccount,
  onOpenSettings,
}: {
  onJoinRoom: (code: string) => void;
  onOpenScanner: () => void;
  onCreateHost: (gameType?: GameId) => void;
  onOpenAccount: () => void;
  onOpenSettings: () => void;
}) {
  const [code, setCode] = useState('');

  const handleJoin = () => {
    const clean = toLatinDigits(code).trim();
    if (!/^\d{4}$/.test(clean)) return;
    haptics.medium();
    onJoinRoom(clean);
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      {/* Top utility bar */}
      <View style={styles.topRow}>
        <Pressable onPress={onOpenAccount} style={styles.iconBtn}>
          <Ionicons name="person-circle-outline" size={22} color={COLORS.text} />
          <Text style={styles.iconBtnText}>حسابي</Text>
        </Pressable>
        <Pressable onPress={onOpenSettings} style={styles.iconBtn}>
          <Ionicons name="settings-outline" size={20} color={COLORS.muted} />
        </Pressable>
      </View>

      {/* Hero */}
      <View style={styles.hero}>
        <View style={styles.logoBox}>
          <Ionicons name="dice" size={42} color={COLORS.accentInk} />
        </View>
        <Text style={styles.title}>ألعاب الشلة</Text>
        <Text style={styles.subtitle}>13 لعبة جماعية للشلة — ادخل من جوالك أو افتح غرفة كمضيف</Text>
      </View>

      {/* Primary Action: Player Join + QR Scan */}
      <Card style={styles.joinCard}>
        <Text style={styles.sectionTitle}>عندك رقم غرفة؟ ادخل كلاعب</Text>
        <View style={styles.joinRow}>
          <TextInput
            style={styles.codeInput}
            value={code}
            onChangeText={(v) => setCode(toLatinDigits(v).replace(/\D/g, '').slice(0, 4))}
            placeholder="1234"
            placeholderTextColor={COLORS.muted}
            keyboardType="number-pad"
            maxLength={4}
            returnKeyType="go"
            onSubmitEditing={handleJoin}
          />
          <Button
            title="ادخل"
            variant="primary"
            size="lg"
            disabled={code.length !== 4}
            onPress={handleJoin}
            style={{ minWidth: 100 }}
          />
        </View>
        <Button
          title="امسح الباركود بالكاميرا"
          icon="qr-code-outline"
          variant="default"
          size="lg"
          onPress={onOpenScanner}
        />
      </Card>

      {/* Primary Action: Host Room */}
      <Card style={styles.hostCard}>
        <View style={styles.hostHead}>
          <Ionicons name="tv-outline" size={26} color={COLORS.accent} />
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>تبي تفتح غرفة جديدة؟</Text>
            <Text style={styles.muted}>افتح غرفة كمضيف وطلع الباركود للشلة، وتقدر تبدّل بين كل الألعاب</Text>
          </View>
        </View>
        <Button
          title="افتح غرفة جديدة (مضيف)"
          icon="add-circle-outline"
          variant="primary"
          size="lg"
          onPress={() => onCreateHost()}
        />
      </Card>

      {/* Games Grid */}
      <Text style={styles.gridTitle}>أو اختر لعبة وافتح غرفتها مباشرة</Text>
      <View style={styles.grid}>
        {GAME_CATALOG.map((g) => (
          <Pressable
            key={g.id}
            onPress={() => {
              haptics.light();
              onCreateHost(g.id);
            }}
            style={({ pressed }) => [
              styles.tile,
              { backgroundColor: g.card, borderColor: `${g.accent}55`, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            {g.cover ? (
              <Image
                source={{ uri: `${DEFAULT_SERVER_URL}/covers/${g.id}.webp` }}
                style={styles.tileCover}
                resizeMode="cover"
              />
            ) : (
              <View style={[styles.tileIcon, { backgroundColor: `${g.accent}22` }]}>
                <Ionicons name={(g.icon as any) || 'game-controller-outline'} size={28} color={g.accent} />
              </View>
            )}
            <View style={styles.tileBody}>
              <Text style={styles.tileName}>{g.name}</Text>
              <Text style={styles.tileTag} numberOfLines={2}>{g.tagline}</Text>
              <View style={styles.tileMeta}>
                <Pill text={g.modeLabel} color={g.accent} bg="rgba(0,0,0,0.34)" />
              </View>
            </View>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 18, paddingBottom: 42, gap: 14 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  iconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  iconBtnText: { fontFamily: FONTS.bold, fontSize: 14, color: COLORS.text },
  hero: { alignItems: 'center', gap: 8, paddingVertical: 8 },
  logoBox: {
    width: 74,
    height: 74,
    borderRadius: 22,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: FONTS.extraBold, fontSize: 32, color: COLORS.text },
  subtitle: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center', lineHeight: 22 },
  joinCard: { gap: 12 },
  hostCard: { gap: 12, borderColor: 'rgba(255,210,63,0.35)' },
  hostHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionTitle: { fontFamily: FONTS.bold, fontSize: 17, color: COLORS.text },
  muted: { fontFamily: FONTS.regular, fontSize: 13, color: COLORS.muted, marginTop: 2 },
  joinRow: { flexDirection: 'row', gap: 10 },
  codeInput: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: '#fff',
    fontFamily: FONTS.extraBold,
    fontSize: 24,
    letterSpacing: 6,
    textAlign: 'center',
  },
  gridTitle: { fontFamily: FONTS.bold, fontSize: 16, color: COLORS.muted, marginTop: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' },
  tile: {
    width: '48.4%',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
  },
  tileCover: {
    width: '100%',
    height: 112,
  },
  tileBody: {
    padding: 12,
    gap: 5,
  },
  tileIcon: {
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileName: { fontFamily: FONTS.extraBold, fontSize: 17, color: COLORS.text },
  tileTag: { fontFamily: FONTS.regular, fontSize: 12, color: COLORS.muted, lineHeight: 18, minHeight: 36 },
  tileMeta: { flexDirection: 'row', marginTop: 2 },
});
