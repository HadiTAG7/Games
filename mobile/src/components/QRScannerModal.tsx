import React, { useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../theme';
import { Button } from './UI';
import { parseRoomQR, ParsedQR } from '../lib/format';
import { haptics } from '../lib/haptics';

export function QRScannerModal({
  visible,
  onClose,
  onScanned,
}: {
  visible: boolean;
  onClose: () => void;
  onScanned: (parsed: NonNullable<ParsedQR>) => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');

  const handleBarcode = ({ data }: { data: string }) => {
    if (locked) return;
    const parsed = parseRoomQR(data);
    if (!parsed) {
      setError('هذا الباركود مو لغرفة «ألعاب الشلة»');
      return;
    }
    setLocked(true);
    haptics.success();
    onScanned(parsed);
    setTimeout(() => {
      setLocked(false);
      setError('');
    }, 800);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>امسح باركود الغرفة</Text>
          <Button title="إغلاق" size="sm" variant="ghost" icon="close" onPress={onClose} />
        </View>

        {!permission ? (
          <View style={styles.center}>
            <Text style={styles.muted}>جاري فحص صلاحية الكاميرا…</Text>
          </View>
        ) : !permission.granted ? (
          <View style={styles.center}>
            <Ionicons name="camera-outline" size={56} color={COLORS.accent} />
            <Text style={styles.permText}>نحتاج إذن الكاميرا عشان تمسح باركود الغرفة أو باركود تحكم المضيف</Text>
            <Button title="السماح بالكاميرا" variant="primary" size="lg" onPress={requestPermission} />
          </View>
        ) : (
          <View style={styles.camWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarcode}
            />
            <View style={styles.overlay}>
              <View style={styles.frame} />
              <Text style={styles.hint}>وجّه الكاميرا على باركود الغرفة أو باركود «تحكم من جوالك»</Text>
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg, paddingTop: 48 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 14,
  },
  title: { fontFamily: FONTS.extraBold, fontSize: 20, color: COLORS.text },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 16 },
  muted: { fontFamily: FONTS.medium, fontSize: 16, color: COLORS.muted },
  permText: { fontFamily: FONTS.medium, fontSize: 16, color: COLORS.text, textAlign: 'center', lineHeight: 26 },
  camWrap: { flex: 1, overflow: 'hidden', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.28)',
    padding: 24,
    gap: 18,
  },
  frame: {
    width: 240,
    height: 240,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: COLORS.accent,
    backgroundColor: 'transparent',
  },
  hint: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#fff',
    textAlign: 'center',
    backgroundColor: 'rgba(21,12,44,0.82)',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 14,
  },
  error: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#fff',
    backgroundColor: COLORS.bad,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
});
