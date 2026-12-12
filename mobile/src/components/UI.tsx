import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RoomText as Text, useMajlis } from './Majlis';
import { COLORS, FONTS } from '../theme';
import { secondsLeft } from '../lib/socket';
import { haptics } from '../lib/haptics';
import { pointsText, teamLabel } from '../lib/format';
import { NightState, StandingRow } from '../types';

export const RoomCardColor = React.createContext(COLORS.card);

export function AppText({
  children,
  style,
  weight = 'regular',
  numberOfLines,
}: {
  children: React.ReactNode;
  style?: TextStyle | TextStyle[] | false | null;
  weight?: 'regular' | 'medium' | 'bold' | 'extraBold';
  numberOfLines?: number;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[{ fontFamily: FONTS[weight], color: COLORS.text, textAlign: 'right' }, style]}
    >
      {children}
    </Text>
  );
}

export function Card({
  children,
  style,
  bg,
}: {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  bg?: string;
}) {
  const { contrast } = useMajlis();
  const roomCard = React.useContext(RoomCardColor);
  return (
    <View style={[styles.card, { backgroundColor: bg || roomCard }, style,
      contrast && { backgroundColor: '#15161b', borderColor: '#969ba7' }]}>
      {children}
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = 'default',
  size = 'md',
  icon,
  disabled,
  style,
  accent,
}: {
  title: string;
  onPress: () => void;
  variant?: 'default' | 'primary' | 'danger' | 'ghost' | 'good' | 'red' | 'blue';
  size?: 'sm' | 'md' | 'lg';
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  style?: ViewStyle | ViewStyle[];
  accent?: string;
}) {
  const { contrast } = useMajlis();
  const bg =
    variant === 'primary'
      ? accent || COLORS.accent
      : variant === 'danger'
        ? COLORS.bad
        : variant === 'good'
          ? COLORS.good
          : variant === 'red'
            ? COLORS.red
            : variant === 'blue'
              ? COLORS.blue
              : variant === 'ghost'
                ? 'transparent'
                : 'rgba(255,255,255,0.12)';
  const fg =
    variant === 'primary' || variant === 'good' || (contrast && ['red', 'blue', 'danger'].includes(variant))
      ? COLORS.accentInk
      : COLORS.text;
  const borderColor = contrast ? '#969ba7' : variant === 'ghost' ? COLORS.border : 'transparent';

  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        haptics.light();
        onPress();
      }}
      style={({ pressed }) => [
        styles.btn,
        size === 'sm' ? styles.btnSm : size === 'lg' ? styles.btnLg : null,
        { backgroundColor: bg, borderColor, opacity: disabled ? 0.45 : pressed ? 0.82 : 1 },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={size === 'sm' ? 16 : 20} color={fg} /> : null}
      <Text
        style={[
          styles.btnText,
          size === 'sm' ? styles.btnTextSm : size === 'lg' ? styles.btnTextLg : null,
          { color: fg },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

export function Pill({
  text,
  color,
  bg,
  icon,
}: {
  text: string;
  color?: string;
  bg?: string;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <View style={[styles.pill, bg ? { backgroundColor: bg } : null]}>
      {icon ? <Ionicons name={icon} size={14} color={color || COLORS.text} /> : null}
      <Text style={[styles.pillText, color ? { color } : null]}>{text}</Text>
    </View>
  );
}

export function Banner({
  text,
  kind = 'info',
  icon,
}: {
  text: string;
  kind?: 'good' | 'bad' | 'info' | 'neutral';
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const bg =
    kind === 'good'
      ? COLORS.goodBg
      : kind === 'bad'
        ? COLORS.badBg
        : kind === 'info'
          ? COLORS.infoBg
          : 'rgba(255,255,255,0.08)';
  const border =
    kind === 'good'
      ? COLORS.good
      : kind === 'bad'
        ? COLORS.bad
        : kind === 'info'
          ? COLORS.info
          : COLORS.border;
  return (
    <View style={[styles.banner, { backgroundColor: bg, borderColor: border }]}>
      {icon ? <Ionicons name={icon} size={18} color={border} /> : null}
      <Text style={[styles.bannerText, { color: COLORS.text }]}>{text}</Text>
    </View>
  );
}

export function TimerBadge({ endsAt }: { endsAt?: number | null }) {
  const [left, setLeft] = useState(() => secondsLeft(endsAt));

  useEffect(() => {
    if (!endsAt) {
      setLeft(0);
      return;
    }
    const tick = () => setLeft(secondsLeft(endsAt));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  if (!endsAt) return null;
  const urgent = left > 0 && left <= 5;
  return (
    <View style={[styles.timer, urgent ? styles.timerUrgent : null]}>
      <Ionicons name="time-outline" size={16} color={urgent ? '#fff' : COLORS.accent} />
      <Text style={[styles.timerText, urgent ? { color: '#fff' } : null]}>{left}</Text>
    </View>
  );
}

export function StandingsList({
  rows,
  highlightId,
  showGain = true,
}: {
  rows: StandingRow[];
  highlightId?: string | null;
  showGain?: boolean;
}) {
  if (!rows?.length) return null;
  return (
    <View style={styles.standings}>
      {rows.map((row) => {
        const isMe = row.id === highlightId;
        const medalColor =
          row.rank === 1 ? '#ffd23f' : row.rank === 2 ? '#d7dce5' : row.rank === 3 ? '#e39b66' : COLORS.muted;
        return (
          <View key={row.id} style={[styles.standingRow, isMe ? styles.standingMe : null]}>
            <View style={[styles.rankCircle, { borderColor: medalColor }]}>
              <Text style={[styles.rankText, { color: medalColor }]}>{row.rank}</Text>
            </View>
            <Text style={styles.standingName} numberOfLines={1}>
              {row.name}
            </Text>
            {showGain && row.gained ? (
              <Text style={[styles.standingGain, row.gained < 0 && { color: COLORS.bad }]}>{row.gained > 0 ? '+' : ''}{row.gained}</Text>
            ) : null}
            <Text style={styles.standingScore}>{row.score}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function TeamScoreboard({
  score,
  teamNames,
  myTeam,
}: {
  score: { red: number; blue: number };
  teamNames?: { red?: string; blue?: string };
  myTeam?: string | null;
}) {
  return (
    <View style={styles.teamBoard}>
      <View style={[styles.teamBox, { backgroundColor: COLORS.redBg, borderColor: myTeam === 'red' ? COLORS.red : 'transparent' }]}>
        <Text style={styles.teamBoxLabel}>{teamLabel('red', teamNames)}</Text>
        <Text style={styles.teamBoxScore}>{score?.red ?? 0}</Text>
      </View>
      <View style={[styles.teamBox, { backgroundColor: COLORS.blueBg, borderColor: myTeam === 'blue' ? COLORS.blue : 'transparent' }]}>
        <Text style={styles.teamBoxLabel}>{teamLabel('blue', teamNames)}</Text>
        <Text style={styles.teamBoxScore}>{score?.blue ?? 0}</Text>
      </View>
    </View>
  );
}

export function SecretHoldCard({
  coverTitle,
  coverSubtitle,
  children,
  holdToReveal = true,
}: {
  coverTitle: string;
  coverSubtitle?: string;
  children: React.ReactNode;
  holdToReveal?: boolean;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open || holdToReveal) return;
    const t = setTimeout(() => setOpen(false), 6500);
    return () => clearTimeout(t);
  }, [open, holdToReveal]);

  return (
    <Pressable
      onPressIn={
        holdToReveal
          ? () => {
              haptics.light();
              setOpen(true);
            }
          : undefined
      }
      onPressOut={holdToReveal ? () => setOpen(false) : undefined}
      onPress={
        !holdToReveal
          ? () => {
              haptics.light();
              setOpen((v) => !v);
            }
          : undefined
      }
      style={[styles.secretCard, open ? styles.secretCardOpen : null]}
    >
      {open ? (
        <View style={styles.secretInner}>{children}</View>
      ) : (
        <View style={styles.secretInner}>
          <Ionicons name="eye-off-outline" size={34} color={COLORS.accent} />
          <Text style={styles.secretCoverTitle}>{coverTitle}</Text>
          {coverSubtitle ? <Text style={styles.secretCoverSub}>{coverSubtitle}</Text> : null}
        </View>
      )}
    </Pressable>
  );
}

export function NightCrownModal({
  night,
  meId,
  onClose,
}: {
  night?: NightState | null;
  meId?: string | null;
  onClose?: () => void;
}) {
  if (!night?.crowned || !night.standings?.length) return null;
  const champs = night.standings.filter((r) => r.rank === 1);
  const mine = champs.some((r) => r.id === meId);
  return (
    <Modal visible transparent animationType="fade">
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <Ionicons name="trophy" size={54} color={COLORS.accent} />
          <Text style={styles.modalKicker}>{champs.length > 1 ? 'أبطال السهرة' : 'بطل السهرة'}</Text>
          <Text style={styles.modalTitle}>
            {mine ? 'أنت بطل السهرة!' : champs.map((c) => c.name).join(' و ')}
          </Text>
          <Text style={styles.modalSub}>{pointsText(champs[0].points)}</Text>
          <StandingsList
            rows={night.standings.slice(0, 6).map((r) => ({
              id: r.id,
              name: r.name,
              score: r.points,
              rank: r.rank,
            }))}
            highlightId={meId}
            showGain={false}
          />
          {onClose ? (
            <Button title="رجوع للغرفة" variant="primary" size="lg" onPress={onClose} style={{ width: '100%' }} />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
  },
  btnSm: { minHeight: 42, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10 },
  btnLg: { paddingVertical: 15, paddingHorizontal: 20, borderRadius: 16 },
  btnText: { flexShrink: 1, textAlign: 'center', fontFamily: FONTS.bold, fontSize: 16 },
  btnTextSm: { fontSize: 14 },
  btnTextLg: { fontSize: 18 },
  pill: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  pillText: { flexShrink: 1, fontFamily: FONTS.bold, fontSize: 13, color: COLORS.text },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  bannerText: { flex: 1, fontFamily: FONTS.medium, fontSize: 15, textAlign: 'right' },
  timer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'center',
    backgroundColor: 'rgba(255,210,63,0.16)',
    borderWidth: 1,
    borderColor: COLORS.accent,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  timerUrgent: { backgroundColor: COLORS.bad, borderColor: COLORS.bad },
  timerText: { fontFamily: FONTS.extraBold, fontSize: 18, color: COLORS.accent },
  standings: { gap: 8, width: '100%' },
  standingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  standingMe: {
    borderWidth: 1,
    borderColor: COLORS.accent,
    backgroundColor: 'rgba(255,210,63,0.12)',
  },
  rankCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: { fontFamily: FONTS.extraBold, fontSize: 14 },
  standingName: { flex: 1, fontFamily: FONTS.bold, fontSize: 15, color: COLORS.text, textAlign: 'right' },
  standingGain: { fontFamily: FONTS.bold, fontSize: 13, color: COLORS.good },
  standingScore: { fontFamily: FONTS.extraBold, fontSize: 17, color: COLORS.accent },
  teamBoard: { flexDirection: 'row', gap: 10 },
  teamBox: {
    flex: 1,
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
    borderWidth: 2,
  },
  teamBoxLabel: { fontFamily: FONTS.bold, fontSize: 14, color: COLORS.text },
  teamBoxScore: { fontFamily: FONTS.extraBold, fontSize: 28, color: '#fff', marginTop: 2 },
  secretCard: {
    minHeight: 165,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 2,
    borderColor: 'rgba(255,210,63,0.4)',
    padding: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secretCardOpen: {
    backgroundColor: 'rgba(255,210,63,0.16)',
    borderColor: COLORS.accent,
  },
  secretInner: { alignItems: 'center', gap: 8, width: '100%' },
  secretCoverTitle: { fontFamily: FONTS.bold, fontSize: 18, color: COLORS.text, textAlign: 'center' },
  secretCoverSub: { fontFamily: FONTS.regular, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,6,22,0.86)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: COLORS.card,
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  modalKicker: { fontFamily: FONTS.bold, fontSize: 14, color: COLORS.accent },
  modalTitle: { fontFamily: FONTS.extraBold, fontSize: 26, color: COLORS.text, textAlign: 'center' },
  modalSub: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.muted },
});
