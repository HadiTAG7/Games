import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Pill } from '../components/UI';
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
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(0);
  const selected = categories[category];
  const games = GAME_CATALOG.filter(game =>
    (!selected.ids || selected.ids.includes(game.id)) &&
    normalize([game.id, game.name, game.tagline, game.modeLabel].join(' ')).includes(normalize(query))
  );
  const validCode = /^[1-9]\d{3}$/.test(code);
  function join() {
    if (!validCode) return;
    haptics.medium();
    onJoinRoom(code);
  }
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.row}>
        <Text style={styles.brand}>ألعاب الشلة</Text>
        <Pressable onPress={onOpenAccount} accessibilityRole="button" accessibilityLabel="حسابي" style={styles.tool}>
          <Ionicons name="person-outline" color={COLORS.text} size={22} />
        </Pressable>
        <Pressable onPress={onOpenSettings} accessibilityRole="button" accessibilityLabel="الإعدادات" style={styles.tool}>
          <Ionicons name="settings-outline" color={COLORS.text} size={22} />
        </Pressable>
      </View>
      <View style={styles.hero}>
        <Text style={styles.title}>الشلة كاملة؟ <Text style={styles.gold}>يلا نلعب!</Text></Text>
        <Button title="أنشئ غرفة" variant="primary" size="lg" onPress={() => onCreateHost()} />
        <View style={styles.join}>
          <TextInput value={code} keyboardType="number-pad" accessibilityLabel="رمز الغرفة" placeholder="رمز الغرفة"
            onChangeText={text => setCode(toLatinDigits(text).replace(/\D/g, '').slice(0, 4))}
            onSubmitEditing={join} placeholderTextColor={COLORS.muted} style={styles.code} />
          <Button title="دخول" disabled={!validCode} onPress={join} />
          <Pressable onPress={onOpenScanner} accessibilityRole="button" accessibilityLabel="مسح رمز الغرفة بالكاميرا" style={styles.tool}>
            <Ionicons name="qr-code-outline" color={COLORS.text} size={25} />
          </Pressable>
        </View>
      </View>
      <View style={styles.row}>
        <Text style={styles.heading}>وش نلعب؟</Text>
        <Pill text={String(games.length)} color={COLORS.accent} bg={COLORS.cardAlt} />
      </View>
      <View style={styles.search}>
        <Ionicons name="search-outline" color={COLORS.muted} size={21} />
        <TextInput value={query} onChangeText={setQuery} placeholder="ابحث عن لعبة" accessibilityLabel="ابحث عن لعبة"
          placeholderTextColor={COLORS.muted} style={styles.input} returnKeyType="search" />
        {!!query && <Pressable accessibilityRole="button" accessibilityLabel="مسح البحث" onPress={() => setQuery('')} hitSlop={10}>
          <Ionicons name="close-circle" size={22} color={COLORS.muted} />
        </Pressable>}
      </View>
      <View style={styles.filters}>
        {categories.map((item, index) => (
          <Pressable key={item.label} accessibilityRole="button" accessibilityState={{ selected: category === index }}
            style={[styles.filter, category === index && styles.active]} onPress={() => setCategory(index)}>
            <Text style={[styles.filterText, category === index && styles.ink]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
      {!games.length && <Button title="اعرض كل الألعاب" onPress={() => { setQuery(''); setCategory(0); }} />}
      <View style={styles.grid}>
        {games.map(game => (
          <Pressable key={game.id} accessibilityRole="button" accessibilityLabel={game.name + '، ' + game.tagline}
            onPress={() => { haptics.light(); onCreateHost(game.id); }}
            style={({ pressed }) => [styles.tile, { backgroundColor: game.card, opacity: pressed ? 0.75 : 1 }]}>
            <Image source={{ uri: DEFAULT_SERVER_URL + '/covers/' + game.id + '.webp' }} style={styles.cover} resizeMode="cover" />
            <View style={styles.caption}>
              <Text style={styles.gameName}>{game.name}</Text>
              <Text style={[styles.mode, { color: game.accent }]}>{game.modeLabel}</Text>
              <Text style={styles.tagline}>{game.tagline}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const categories: { label: string; ids?: GameId[] }[] = [
  { label: 'الكل' },
  { label: 'معلومات', ids: ['seen', 'letters', 'feud', 'truth', 'top10', 'mystery', 'auction'] },
  { label: 'خداع وتخمين', ids: ['herd', 'outsider', 'mafia', 'who', 'scam', 'faker', 'scale'] },
  { label: 'سرعة', ids: ['time', 'letters', 'truth', 'fazaa', 'auction', 'dallal'] },
  { label: 'تعاون', ids: ['fazaa', 'dallal'] },
];
function normalize(text: string) {
  return toLatinDigits(text).toLowerCase().replace(/[ـً-ٰٟ\s؟]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#100e20' },
  content: { width: '100%', maxWidth: 740, alignSelf: 'center', padding: 16, gap: 14, paddingBottom: 44 },
  row: { flexDirection: 'row-reverse', gap: 10, alignItems: 'center' },
  brand: { flex: 1, fontFamily: FONTS.extraBold, fontSize: 25, textAlign: 'right', color: COLORS.text },
  tool: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.cardAlt, borderRadius: 15 },
  hero: { backgroundColor: '#6234c7', borderRadius: 25, padding: 16, gap: 14 },
  title: { color: '#fff', fontFamily: FONTS.extraBold, fontSize: 29, textAlign: 'center' },
  gold: { color: '#ffdf68' },
  join: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, padding: 6, backgroundColor: '#171329', borderRadius: 18 },
  code: { flex: 1, fontFamily: FONTS.bold, fontSize: 18, color: COLORS.text, textAlign: 'center', minHeight: 46 },
  heading: { flex: 1, fontFamily: FONTS.extraBold, fontSize: 23, color: COLORS.text, textAlign: 'right' },
  search: { flexDirection: 'row-reverse', gap: 10, alignItems: 'center', paddingHorizontal: 14, backgroundColor: COLORS.card, borderRadius: 16 },
  input: { flex: 1, fontFamily: FONTS.medium, fontSize: 16, color: COLORS.text, minHeight: 48, textAlign: 'right' },
  filters: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  filter: { padding: 10, backgroundColor: COLORS.cardAlt, borderRadius: 18 },
  active: { backgroundColor: '#ffdf68' },
  filterText: { fontFamily: FONTS.bold, fontSize: 14, color: COLORS.text },
  ink: { color: '#19142e' },
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  tile: { width: '48.5%', borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border },
  cover: { width: '100%', aspectRatio: 1.5 },
  caption: { padding: 12, gap: 4 },
  gameName: { color: COLORS.text, fontFamily: FONTS.extraBold, fontSize: 18, textAlign: 'right' },
  mode: { fontFamily: FONTS.bold, fontSize: 13, textAlign: 'right' },
  tagline: { color: '#ded9ed', fontFamily: FONTS.regular, fontSize: 14, textAlign: 'right' },
});
