import React, { useCallback, useEffect, useState } from 'react';
import { I18nManager, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  useFonts,
  Tajawal_400Regular,
  Tajawal_500Medium,
  Tajawal_700Bold,
  Tajawal_800ExtraBold,
} from '@expo-google-fonts/tajawal';

import { DEFAULT_SERVER_URL, GameId } from './src/config';
import { COLORS, FONTS } from './src/theme';
import { getHapticsEnabled, getServerUrl, setHapticsEnabled, setServerUrl } from './src/lib/storage';
import { setHapticsState } from './src/lib/haptics';
import { ParsedQR } from './src/lib/format';
import { QRScannerModal } from './src/components/QRScannerModal';
import { MajlisProvider } from './src/components/Majlis';
import { HomeScreen } from './src/screens/HomeScreen';
import { PlayerRoomScreen } from './src/screens/PlayerRoomScreen';
import { HostRoomScreen } from './src/screens/HostRoomScreen';
import { AccountScreen } from './src/screens/AccountScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';

// Ensure Arabic RTL layout on native iOS & Android
if (!I18nManager.isRTL) {
  try {
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(true);
  } catch {
    // ignore in environments where forceRTL is unavailable
  }
}

type Route =
  | { screen: 'home' }
  | { screen: 'player'; code: string }
  | { screen: 'host'; gameType?: GameId; remote?: { code: string; hostToken: string } }
  | { screen: 'account' }
  | { screen: 'settings' };

export default function App() {
  const [fontsLoaded] = useFonts({
    Tajawal_400Regular,
    Tajawal_500Medium,
    Tajawal_700Bold,
    Tajawal_800ExtraBold,
  });

  const [route, setRoute] = useState<Route>({ screen: 'home' });
  const [serverUrl, setServerUrlState] = useState(DEFAULT_SERVER_URL);
  const [hapticsOn, setHapticsOn] = useState(true);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ text: string; kind: 'error' | 'ok' } | null>(null);

  useEffect(() => {
    getServerUrl().then(setServerUrlState);
    getHapticsEnabled().then((on) => {
      setHapticsOn(on);
      setHapticsState(on);
    });
  }, []);

  const toast = useCallback((text: string, kind: 'error' | 'ok' = 'error') => {
    setToastMsg({ text, kind });
    setTimeout(() => {
      setToastMsg((cur) => (cur?.text === text ? null : cur));
    }, 3200);
  }, []);

  const handleChangeServerUrl = async (next: string) => {
    const clean = await setServerUrl(next);
    setServerUrlState(clean);
  };

  const handleToggleHaptics = async (on: boolean) => {
    setHapticsOn(on);
    setHapticsState(on);
    await setHapticsEnabled(on);
  };

  const handleScannedQR = async (parsed: NonNullable<ParsedQR>) => {
    setScannerOpen(false);
    if (parsed.serverUrl && parsed.serverUrl !== serverUrl) {
      await handleChangeServerUrl(parsed.serverUrl);
    }
    if (parsed.kind === 'host-remote') {
      setRoute({ screen: 'host', remote: { code: parsed.code, hostToken: parsed.hostToken } });
    } else {
      setRoute({ screen: 'player', code: parsed.code });
    }
  };

  if (!fontsLoaded) {
    return (
      <View style={styles.splash}>
        <StatusBar style="light" />
      </View>
    );
  }

  return (
    <MajlisProvider><SafeAreaProvider>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <StatusBar style="light" />

        {route.screen === 'home' ? (
          <HomeScreen
            onJoinRoom={(code) => setRoute({ screen: 'player', code })}
            onOpenScanner={() => setScannerOpen(true)}
            onCreateHost={(gameType) => setRoute({ screen: 'host', gameType })}
            onOpenAccount={() => setRoute({ screen: 'account' })}
            onOpenSettings={() => setRoute({ screen: 'settings' })}
          />
        ) : route.screen === 'player' ? (
          <PlayerRoomScreen
            initialCode={route.code}
            serverUrl={serverUrl}
            onExit={() => setRoute({ screen: 'home' })}
            toast={toast}
          />
        ) : route.screen === 'host' ? (
          <HostRoomScreen
            initialGame={route.gameType}
            remoteConnect={route.remote ?? null}
            serverUrl={serverUrl}
            onExit={() => setRoute({ screen: 'home' })}
            toast={toast}
          />
        ) : route.screen === 'account' ? (
          <AccountScreen
            serverUrl={serverUrl}
            onBack={() => setRoute({ screen: 'home' })}
            toast={toast}
          />
        ) : (
          <SettingsScreen
            serverUrl={serverUrl}
            hapticsOn={hapticsOn}
            onChangeServerUrl={handleChangeServerUrl}
            onToggleHaptics={handleToggleHaptics}
            onBack={() => setRoute({ screen: 'home' })}
            toast={toast}
          />
        )}

        <QRScannerModal
          visible={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onScanned={handleScannedQR}
        />

        {toastMsg ? (
          <View
            pointerEvents="none"
            style={[
              styles.toast,
              { backgroundColor: toastMsg.kind === 'ok' ? COLORS.good : COLORS.bad },
            ]}
          >
            <Text
              style={[
                styles.toastText,
                { color: toastMsg.kind === 'ok' ? COLORS.accentInk : '#fff' },
              ]}
            >
              {toastMsg.text}
            </Text>
          </View>
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider></MajlisProvider>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, backgroundColor: COLORS.bg },
  safe: { flex: 1, backgroundColor: COLORS.bg },
  toast: {
    position: 'absolute',
    bottom: 28,
    left: 20,
    right: 20,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: 'center',
    elevation: 6,
  },
  toastText: { fontFamily: FONTS.bold, fontSize: 15, textAlign: 'center' },
});
