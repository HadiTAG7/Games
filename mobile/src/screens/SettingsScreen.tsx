import React, { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Button, Card } from '../components/UI';
import { MajlisControls } from '../components/Majlis';
import { DEFAULT_SERVER_URL } from '../config';
import { COLORS, FONTS } from '../theme';

export function SettingsScreen({
  serverUrl,
  hapticsOn,
  onChangeServerUrl,
  onToggleHaptics,
  onBack,
  toast,
}: {
  serverUrl: string;
  hapticsOn: boolean;
  onChangeServerUrl: (url: string) => Promise<void>;
  onToggleHaptics: (on: boolean) => Promise<void>;
  onBack: () => void;
  toast: (msg: string, kind?: 'error' | 'ok') => void;
}) {
  const [urlInput, setUrlInput] = useState(serverUrl);

  const saveUrl = async () => {
    await onChangeServerUrl(urlInput);
    toast('تم حفظ رابط السيرفر', 'ok');
  };

  return (
    <View style={styles.root}>
      <View style={styles.topbar}>
        <Button size="sm" variant="ghost" icon="arrow-forward" title="رجوع" onPress={onBack} />
        <Text style={styles.brand}>الإعدادات</Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <MajlisControls />
        <Card>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.h2}>الاهتزاز (Haptics)</Text>
              <Text style={styles.muted}>اهتزاز عند ضغط البازر والإجابات</Text>
            </View>
            <Switch
              value={hapticsOn}
              onValueChange={onToggleHaptics}
              trackColor={{ false: '#3b335c', true: COLORS.accent }}
              thumbColor="#fff"
            />
          </View>
        </Card>

        <Card>
          <Text style={styles.h2}>رابط السيرفر</Text>
          <Text style={styles.muted}>الافتراضي هو السيرفر الرسمي، وتقدر تغيّره لو تشغّل سيرفر محلي على الواي فاي.</Text>
          <TextInput
            style={styles.input}
            value={urlInput}
            onChangeText={setUrlInput}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={DEFAULT_SERVER_URL}
            placeholderTextColor={COLORS.muted}
          />
          <View style={styles.rowGap}>
            <Button title="حفظ" variant="primary" onPress={saveUrl} style={{ flex: 1 }} />
            <Button
              title="الافتراضي"
              variant="ghost"
              onPress={async () => {
                setUrlInput(DEFAULT_SERVER_URL);
                await onChangeServerUrl(DEFAULT_SERVER_URL);
                toast('رجع للرابط الافتراضي', 'ok');
              }}
            />
          </View>
        </Card>

        <Card>
          <Text style={styles.h2}>الخصوصية والمعلومات</Text>
          <Button
            title="سياسة الخصوصية"
            variant="ghost"
            icon="shield-checkmark-outline"
            onPress={() => Linking.openURL(`${serverUrl}/privacy`)}
          />
          <Text style={styles.version}>ألعاب الشلة · الإصدار 1.0.0 (Android & iOS)</Text>
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  brand: { fontFamily: FONTS.extraBold, fontSize: 18, color: COLORS.text },
  scroll: { padding: 16, gap: 14 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  rowGap: { flexDirection: 'row', gap: 8 },
  h2: { fontFamily: FONTS.bold, fontSize: 17, color: COLORS.text },
  muted: { fontFamily: FONTS.regular, fontSize: 13, color: COLORS.muted },
  input: {
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: '#fff',
    fontFamily: FONTS.regular,
    fontSize: 14,
    textAlign: 'left',
  },
  version: { fontFamily: FONTS.medium, fontSize: 13, color: COLORS.muted, textAlign: 'center', marginTop: 4 },
});
