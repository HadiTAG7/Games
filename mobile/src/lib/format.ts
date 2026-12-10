export function toLatinDigits(text: string): string {
  return String(text ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function pointsText(n: number): string {
  if (n < 0) return `−${-n} نقطة`;
  if (n === 1) return 'نقطة وحدة';
  if (n === 2) return 'نقطتين';
  return n >= 3 && n <= 10 ? `${n} نقاط` : `${n} نقطة`;
}

export function teamLabel(team: 'red' | 'blue' | string, customNames?: { red?: string; blue?: string }): string {
  if (team === 'red') return customNames?.red?.trim() || 'الفريق الأحمر';
  if (team === 'blue') return customNames?.blue?.trim() || 'الفريق الأزرق';
  return team;
}

export function otherTeam(team: 'red' | 'blue'): 'red' | 'blue' {
  return team === 'red' ? 'blue' : 'red';
}

export function resolveMediaUrl(serverUrl: string, raw?: string | null): string | null {
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  const base = serverUrl.replace(/\/+$/, '');
  return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

export type ParsedQR =
  | { kind: 'player'; code: string; serverUrl?: string }
  | { kind: 'host-remote'; code: string; hostToken: string; serverUrl?: string }
  | null;

/** Parses either a 4-digit room code, a player join URL (/play?room=1234), or a host remote URL (/host?code=1234&token=...). */
export function parseRoomQR(raw: string): ParsedQR {
  const cleaned = toLatinDigits(raw).trim();
  if (/^\d{4}$/.test(cleaned)) {
    return { kind: 'player', code: cleaned };
  }
  try {
    const u = new URL(cleaned);
    const origin = `${u.protocol}//${u.host}`;
    const room = toLatinDigits(u.searchParams.get('room') ?? '').trim();
    if (/^\d{4}$/.test(room)) {
      return { kind: 'player', code: room, serverUrl: origin };
    }
    const code = toLatinDigits(u.searchParams.get('code') ?? '').trim();
    const token = (u.searchParams.get('token') ?? '').trim();
    if (/^\d{4}$/.test(code) && token) {
      return { kind: 'host-remote', code, hostToken: token, serverUrl: origin };
    }
  } catch {
    // Fallback: extract any 4-digit code in text
    const m = cleaned.match(/\b(\d{4})\b/);
    if (m) return { kind: 'player', code: m[1] };
  }
  return null;
}

export const MAFIA_ROLES: Record<string, { name: string; goal: string; icon: string }> = {
  mafia: { name: 'مافيا', goal: 'تتفقون بالليل على ضحية، وتخفون أنفسكم بالنهار', icon: 'skull-outline' },
  silencer: { name: 'مافيا التسكيت', goal: 'من المافيا: كل ليلة تسكّت واحد، ما يتكلم ولا يصوّت باليوم الجاي', icon: 'mic-off-outline' },
  doctor: { name: 'دكتور', goal: 'كل ليلة تنقذ شخص من المافيا', icon: 'medkit-outline' },
  police: { name: 'شرطي', goal: 'كل ليلة تكشف شخص: مافيا أو لا', icon: 'shield-checkmark-outline' },
  sniper: { name: 'قنّاص', goal: 'عندك طلقة وحدة بس في اللعبة كلها', icon: 'locate-outline' },
  mayor: { name: 'عمدة', goal: 'مع المدينة، وصوتك في التصويت ينحسب بصوتين', icon: 'ribbon-outline' },
  jester: { name: 'مهرّج', goal: 'فوزك الوحيد لو صوّتوا يطلّعونك بالنهار!', icon: 'happy-outline' },
  citizen: { name: 'مواطن', goal: 'اكشفوا المافيا في النقاش والتصويت', icon: 'person-outline' },
};

export function mafiaWinnerText(winner?: string | null): string {
  if (winner === 'town') return 'فازت المدينة!';
  if (winner === 'mafia') return 'فازت المافيا!';
  if (winner === 'jester') return 'فاز المهرّج!';
  return 'انتهت اللعبة';
}

export const T10_LIFELINES: Record<string, { name: string; desc: string; icon: string }> = {
  hint: { name: 'تلميح', desc: 'تلميح سري لإجابة مخفية في القائمة', icon: 'bulb-outline' },
  trap: { name: 'كشف فخ', desc: 'يكشف أحد الفخوخ بأمان', icon: 'shield-outline' },
  double: { name: 'مضاعفة ×2', desc: 'يضاعف نقاط دورك الحالي مرتين', icon: 'flash-outline' },
};
