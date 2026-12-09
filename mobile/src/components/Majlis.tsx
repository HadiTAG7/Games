import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Switch, Text, TextProps, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { COLORS, FONTS } from '../theme';

type Pref = 'large' | 'contrast' | 'speech';
const defaults = { large: false, contrast: false, speech: false };
const storageKey = 'alshilla:majlis';
const Display = createContext({
  ...defaults,
  set: (_key: Pref, _value: boolean) => {},
});

export function MajlisProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState(defaults);
  const latest = useRef(defaults);
  const touched = useRef(false);
  useEffect(() => {
    AsyncStorage.getItem(storageKey).then(raw => {
      if (!raw || touched.current) return;
      const saved = JSON.parse(raw);
      latest.current = { large: saved.large === true, contrast: saved.contrast === true, speech: saved.speech === true };
      setPrefs(latest.current);
    }).catch(() => {});
  }, []);
  function set(key: Pref, value: boolean) {
    touched.current = true;
    latest.current = { ...latest.current, [key]: value };
    setPrefs(latest.current);
    AsyncStorage.setItem(storageKey, JSON.stringify(latest.current)).catch(() => {});
  }
  return <Display.Provider value={{ ...prefs, set }}>{children}</Display.Provider>;
}

export const useMajlis = () => useContext(Display);

export function RoomText({ style, ...props }: TextProps) {
  const { large, contrast } = useMajlis();
  const base = StyleSheet.flatten(style) || {};
  const size = base.fontSize ?? 14;
  return <Text {...props} style={[style,
    large && { fontSize: Math.round(size * 1.25) },
    large && base.lineHeight ? { lineHeight: Math.round(base.lineHeight * 1.25) } : null,
    contrast && base.color === COLORS.muted && { color: '#f4f4f6' },
  ]} />;
}

export function MajlisControls({ host = false }: { host?: boolean }) {
  const [open, setOpen] = useState(false);
  const prefs = useMajlis();
  const labels: [Pref, string][] = [['large', 'تكبير النص'], ['contrast', 'تباين عالٍ']];
  if (host) labels.push(['speech', 'قراءة السؤال العلني تلقائيًا']);
  return <View style={styles.panel}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      onPress={() => setOpen(!open)} style={styles.header}>
      <RoomText style={styles.label}>وضع المجلس</RoomText>
      <RoomText style={styles.label}>{open ? '−' : '+'}</RoomText>
    </Pressable>
    {open && labels.map(([key, label]) => <View key={key} style={styles.row}>
      <RoomText style={styles.label}>{label}</RoomText>
      <Switch accessibilityLabel={label} value={prefs[key]} onValueChange={value => prefs.set(key, value)} />
    </View>)}
  </View>;
}

// Only mount this hook on the host. The server supplies one allowlisted string
// per public prompt, irrespective of any secrets in the host's full payload.
export function usePublicNarration(room: string | undefined, prompt?: { id: string; text: string } | null) {
  const { speech } = useMajlis();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  const id = prompt?.id;
  const text = prompt?.text;
  useEffect(() => {
    let cancelled = false;
    let started = false;
    setNotice('');
    if (!active || !speech || !room || !id || !text) return;
    const failed = () => { if (!cancelled) setNotice('تعذّرت القراءة الصوتية على هذا الجهاز.'); };
    Speech.getAvailableVoicesAsync().then(voices => {
      if (cancelled) return;
      const voice = voices.find(v => /^ar(?:[-_]|$)/i.test(v.language));
      if (!voice) {
        setNotice('أضف صوتًا عربيًا من إعدادات الجهاز لقراءة السؤال.');
        return;
      }
      started = true;
      Speech.speak(text, { language: voice.language, voice: voice.identifier, onError: failed });
    }).catch(failed);
    return () => {
      cancelled = true;
      if (started) Speech.stop().catch(() => {});
    };
  }, [active, speech, room, id, text]);
  return notice;
}

const styles = StyleSheet.create({
  panel: { borderColor: '#888796', borderWidth: 1, borderRadius: 12, backgroundColor: '#191922', paddingHorizontal: 14 },
  header: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  label: { flexShrink: 1, fontFamily: FONTS.bold, color: '#fff', fontSize: 16, textAlign: 'right' },
});
