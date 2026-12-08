import { GAME_BY_ID } from './config';

export const COLORS = {
  bg: '#150c2c',
  card: '#221646',
  cardAlt: '#2b1c56',
  border: 'rgba(255,255,255,0.12)',
  text: '#ffffff',
  muted: '#b9b2d3',
  accent: '#ffd23f',
  accentInk: '#1b1138',
  good: '#2fe0a0',
  goodBg: 'rgba(47,224,160,0.16)',
  bad: '#ff5d7d',
  badBg: 'rgba(255,93,125,0.16)',
  info: '#7cc8ff',
  infoBg: 'rgba(124,200,255,0.16)',
  red: '#ff5268',
  redBg: 'rgba(255,82,104,0.2)',
  blue: '#4da3ff',
  blueBg: 'rgba(77,163,255,0.2)',
};

export const FONTS = {
  regular: 'Tajawal_400Regular',
  medium: 'Tajawal_500Medium',
  bold: 'Tajawal_700Bold',
  extraBold: 'Tajawal_800ExtraBold',
};

export function themeForGame(gameType?: string | null) {
  const meta = gameType ? GAME_BY_ID[gameType] : null;
  if (!meta) {
    return { bg: COLORS.bg, card: COLORS.card, accent: COLORS.accent };
  }
  return { bg: meta.bg, card: meta.card, accent: meta.accent };
}
