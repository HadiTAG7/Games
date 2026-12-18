import React from 'react';
import { Alert, Image, Pressable, Share, StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import QRCode from 'react-native-qrcode-svg';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Pill, StandingsList } from '../../components/UI';
import { GAME_BY_ID, GAME_CATALOG } from '../../config';
import { COLORS, FONTS } from '../../theme';
import { haptics } from '../../lib/haptics';
import { teamLabel } from '../../lib/format';
import { EmitFn, HostJoinInfo } from '../../types';
import { GamePickCard } from '../../components/GamePickCard';

export interface HostGameProps {
  state: any;
  info: HostJoinInfo;
  act: EmitFn;
  serverUrl: string;
  isRemote: boolean;
}

export function HostLobby({ state, info, act, serverUrl }: HostGameProps) {
  const [choosing, setChoosing] = React.useState(false);
  const online = state.players.filter((player: { connected: boolean }) => player.connected).length;
  const meta = GAME_BY_ID[state.gameType];
  const isTeam = Boolean(state.teams);
  const names = state.settings?.teamNames;

  const shareRoom = async () => {
    try {
      await Share.share({
        message: `ادخل غرفتنا في «ألعاب الشلة»!\nرقم الغرفة: ${state.code}\n${info.joinUrl}`,
      });
    } catch {
      // ignore cancel
    }
  };

  const kickPlayer = (p: any) => {
    Alert.alert('طرد لاعب', `تطرد ${p.name} من الغرفة؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'طرد', style: 'destructive', onPress: () => act('host:kick', { playerId: p.id }) },
    ]);
  };

  const toggleCategory = (id: string) => {
    const current: string[] = state.settings?.categories ?? [];
    const maxSeen = state.gameType === 'seen' ? 6 : 999;
    const next = current.includes(id)
      ? current.filter((c) => c !== id)
      : current.length >= maxSeen
        ? current
        : [...current, id];
    act('host:settings', { categories: next });
  };

  const canStart = (() => {
    const count = state.players?.length ?? 0;
    if (state.gameType === 'auction' && !(state.topics ?? []).some((t: { on: boolean }) => t.on) && !state.bankCount) return false;
    if (['fazaa', 'dallal', 'auction'].includes(state.gameType)) {
      return state.players.filter((p: { connected: boolean }) => p.connected).length >= state.rules.minPlayers;
    }
    if (state.gameType === 'seen' && state.settings?.phones === false) {
      return (state.settings?.categories?.length ?? 0) === 6;
    }
    if (state.gameType === 'feud' && state.settings?.phones === false) return true;
    if (isTeam) {
      const okTeams = (state.teams.red?.length ?? 0) > 0 && (state.teams.blue?.length ?? 0) > 0;
      if (state.gameType === 'seen') return okTeams && (state.settings?.categories?.length ?? 0) === 6;
      return okTeams;
    }
    const min = state.rules?.minPlayers ?? 2;
    return count >= min;
  })();

  return (
    <View style={styles.wrap}>
      {/* QR & Join Card */}
      <Card style={styles.centerCard} bg={meta?.card}>
        <Pill icon="people-outline" text={'المتصلون الآن · ' + online} color={COLORS.good} />
        <Text style={styles.h2}>امسحوا الرمز وادخلوا</Text>
        <View style={styles.qrBox}>
          <QRCode value={info.joinUrl} size={170} backgroundColor="#fff" color="#150c2c" />
        </View>
        <Text style={styles.codeLabel}>أو ادخلوا برقم الغرفة</Text>
        <Text style={[styles.bigCode, { color: meta?.accent || COLORS.accent }]}>{state.code}</Text>
        <Button title="مشاركة رابط الغرفة" size="sm" icon="share-social-outline" onPress={shareRoom} />
      </Card>

      {/* Game Switcher */}
      <Button title={choosing ? 'إغلاق قائمة الألعاب' : 'تغيير اللعبة أو التصويت'}
        icon="dice-outline" onPress={() => setChoosing(!choosing)} />
      {choosing && <>
        <GamePickCard host send={act} />
        <Card>
          <Text style={styles.h2}>اختر لعبة للجميع</Text>
          <View style={styles.gameGrid}>
            {(state.games ?? GAME_CATALOG).map((g: any) => {
              const m = GAME_BY_ID[g.id];
              const picked = g.id === state.gameType;
              return (
                <Pressable
                  key={g.id}
                  onPress={() => {
                    setChoosing(false);
                    if (!picked) {
                      haptics.light();
                      act('host:game-type', { gameType: g.id });
                    }
                  }}
                  style={[
                    styles.gameChip,
                    picked ? { backgroundColor: m?.accent || COLORS.accent, borderColor: m?.accent || COLORS.accent } : null,
                  ]}
                >
                  {m?.cover ? (
                    <Image
                      source={{ uri: `${serverUrl.replace(/\/+$/, '')}/covers/${g.id}.webp` }}
                      style={styles.gameThumb}
                      resizeMode="cover"
                    />
                  ) : (
                    <Ionicons
                      name={(m?.icon as any) || 'game-controller-outline'}
                      size={16}
                      color={picked ? COLORS.accentInk : m?.accent || COLORS.text}
                    />
                  )}
                  <Text style={[styles.gameChipText, picked ? { color: COLORS.accentInk } : null]}>{g.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </Card>
      </>}

      {/* Players or Teams */}
      <Card>
        <View style={styles.rowBetween}>
          <Text style={styles.h2}>اللاعبين ({state.players?.length ?? 0})</Text>
          {isTeam ? (
            <Button title="خلط الفرق" size="sm" icon="shuffle" onPress={() => act('host:shuffle', {})} />
          ) : null}
        </View>

        {isTeam ? (
          <View style={styles.teamsRow}>
            {(['red', 'blue'] as const).map((t) => (
              <View
                key={t}
                style={[styles.teamCol, { backgroundColor: t === 'red' ? COLORS.redBg : COLORS.blueBg }]}
              >
                <Text style={styles.teamTitle}>{teamLabel(t, names)}</Text>
                {(state.teams[t] ?? []).map((p: any) => (
                  <Pressable
                    key={p.id}
                    onPress={() => act('host:team', { playerId: p.id, team: t === 'red' ? 'blue' : 'red' })}
                    onLongPress={() => kickPlayer(p)}
                    style={styles.playerChip}
                  >
                    <Text style={styles.playerName}>{p.name}{!p.connected ? ' · منقطع' : ''}</Text>
                    <Ionicons name="swap-horizontal-outline" size={14} color={COLORS.muted} />
                  </Pressable>
                ))}
                {!state.teams[t]?.length ? <Text style={styles.empty}>—</Text> : null}
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.chipsWrap}>
            {(state.players ?? []).map((p: any) => (
              <Pressable key={p.id} onLongPress={() => kickPlayer(p)} style={styles.playerChip}>
                <Text style={[styles.playerName, !p.connected ? { opacity: 0.5 } : null]}>{p.name}{!p.connected ? ' · منقطع' : ''}</Text>
                <Pressable onPress={() => kickPlayer(p)} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color={COLORS.muted} />
                </Pressable>
              </Pressable>
            ))}
            {!state.players?.length ? (
              <Text style={styles.empty}>لسا ما أحد دخل… امسحوا الباركود من جوالاتكم</Text>
            ) : null}
          </View>
        )}
      </Card>

      {/* Quick Per-Game Settings */}
      <Card>
        <Text style={styles.h2}>إعدادات {meta?.name ?? ''}</Text>

        {state.gameType === 'dallal' && <View style={styles.settingBlock}>
          {state.myBanks?.list?.some((b: { on: boolean }) => b.on)
            ? <Text style={styles.label}>تلعبون بالأطقم من بنوككم المختارة.</Text>
            : <><Text style={styles.label}>بنك الألغاز</Text>
              <View style={styles.chipsWrap}>{['classic', 'pictures', 'challenges'].map(source => <Button key={source} size="sm"
                title={source === 'classic' ? 'الدلال الكلاسيكية' : source === 'pictures' ? 'ترتيب الصور · ٣٠ طقمًا' : 'التحدي الشامل · ٨٠ لغزًا'}
                variant={state.settings.setSource === source ? 'primary' : 'default'}
                onPress={() => act('host:settings', { setSource: source })} />)}</View></>}
          <Text style={styles.label}>طريقة اللعب</Text>
          <View style={styles.chipsWrap}>
            {['coop', 'race'].map(mode => <Button key={mode} title={mode === 'race' ? 'سباق الفرق' : 'تعاون الشلة'} size="sm"
              variant={state.settings.mode === mode ? 'primary' : 'default'} onPress={() => act('host:settings', { mode })} />)}
          </View>
          {state.settings.mode === 'race' && <>
            <Text style={styles.label}>عدد الفرق · لاعبان على الأقل لكل فريق</Text>
            <View style={styles.chipsWrap}>{(state.teamCountOptions ?? [2, 3, 4]).map((teamCount: number) => <Button key={teamCount} title={String(teamCount)} size="sm"
              variant={state.settings.teamCount === teamCount ? 'primary' : 'default'} onPress={() => act('host:settings', { teamCount })} />)}</View>
            <Text style={styles.label}>٥ ألغاز مشتركة. الخطأ يوقف الفريق والنقاش ٣٠ ثانية.</Text>
          </>}
        </View>}
        {['dallal', 'auction'].includes(state.gameType) && state.settings.mode !== 'race' && (
          <View style={styles.settingBlock}>
            <Text style={styles.label}>عدد الجولات</Text>
            <View style={styles.chipsWrap}>
              {state.roundsOptions.map((n: number) => (
                <Button key={n} title={String(n)} size="sm" accent={meta?.accent}
                  variant={state.settings.rounds === n ? 'primary' : 'default'}
                  onPress={() => act('host:settings', { rounds: n })} />
              ))}
            </View>
          </View>
        )}
        {state.gameType === 'auction' && state.topics ? (() => {
          const on = state.topics.filter((t: { on: boolean }) => t.on).map((t: { id: string }) => t.id);
          return (
            <View style={styles.settingBlock}>
              <Text style={styles.label}>فئات الموقع · كل جولة من فئة أو بنك غير اللي قبلها</Text>
              <View style={styles.chipsWrap}>
                {state.topics.map((t: { id: string; name: string; count: number; on: boolean }) => (
                  <Button key={t.id} title={`${t.name} (${t.count})`} size="sm" accent={meta?.accent}
                    variant={t.on ? 'primary' : 'default'}
                    onPress={() => act('host:settings', { topics: t.on ? on.filter((id: string) => id !== t.id) : [...on, t.id] })} />
                ))}
              </View>
            </View>
          );
        })() : null}

        {state.gameType === 'top10' || state.gameType === 'letters' ? (
          <View style={styles.settingBlock}>
            <Text style={styles.label}>نظام التحكيم</Text>
            <View style={styles.rowGap}>
              <Button
                size="sm"
                title="تحكيم آلي بالجوال"
                variant={state.settings?.judge === 'auto' ? 'primary' : 'default'}
                accent={meta?.accent}
                onPress={() => act('host:settings', { judge: 'auto' })}
                style={{ flex: 1 }}
              />
              <Button
                size="sm"
                title="حكم إنسان (المضيف)"
                variant={state.settings?.judge !== 'auto' ? 'primary' : 'default'}
                accent={meta?.accent}
                onPress={() => act('host:settings', { judge: 'host' })}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : null}

        {state.gameType === 'herd' ? (
          <View style={styles.settingBlock}>
            <Text style={styles.label}>طور اللعبة</Text>
            <View style={styles.rowGap}>
              <Button
                size="sm"
                title="مع القطيع"
                variant={state.settings?.mode === 'same' ? 'primary' : 'default'}
                accent={meta?.accent}
                onPress={() => act('host:settings', { mode: 'same' })}
                style={{ flex: 1 }}
              />
              <Button
                size="sm"
                title="عكس القطيع"
                variant={state.settings?.mode === 'different' ? 'primary' : 'default'}
                accent={meta?.accent}
                onPress={() => act('host:settings', { mode: 'different' })}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : null}

        {['seen', 'feud'].includes(state.gameType) ? (
          <View style={styles.rowGap}>
            <Button
              size="sm"
              title={state.settings?.phones ? 'اللعب بدون جوالات' : 'اللعب بالجوالات'}
              variant="ghost"
              icon={state.settings?.phones ? 'tv-outline' : 'phone-portrait-outline'}
              onPress={() => act('host:settings', { phones: !state.settings?.phones })}
              style={{ flex: 1 }}
            />
            {state.gameType === 'seen' ? (
              <Button
                size="sm"
                title="6 فئات عشوائية"
                icon="dice-outline"
                onPress={() => act('host:settings', { randomCategories: true })}
                style={{ flex: 1 }}
              />
            ) : null}
          </View>
        ) : null}

        {Array.isArray(state.categories) && state.gameType !== 'herd' ? (
          <View style={styles.settingBlock}>
            <View style={styles.rowBetween}>
              <Text style={styles.label}>
                الفئات ({state.settings?.categories?.length ?? 0}
                {state.gameType === 'seen' ? ' / 6' : ` من ${state.categories.length}`})
              </Text>
              {state.gameType !== 'seen' ? (
                <Button
                  size="sm"
                  variant="ghost"
                  title="الكل"
                  onPress={() => act('host:settings', { categories: state.categories.map((c: any) => c.id) })}
                />
              ) : null}
            </View>
            <View style={styles.chipsWrap}>
              {state.categories.slice(0, 20).map((c: any) => {
                const on = (state.settings?.categories ?? []).includes(c.id);
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => toggleCategory(c.id)}
                    style={[styles.catChip, on ? { backgroundColor: meta?.accent || COLORS.accent } : null]}
                  >
                    <Text style={[styles.catText, on ? { color: COLORS.accentInk } : null]}>{c.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <Button
          title={`ابدأ ${meta?.name ?? 'اللعبة'}`}
          variant="primary"
          size="lg"
          accent={meta?.accent}
          icon="play"
          disabled={!canStart}
          onPress={() => act('host:start', {})}
        />
        {!canStart ? (
          <Text style={styles.hint}>
            {state.gameType === 'seen' && (state.settings?.categories?.length ?? 0) !== 6
              ? 'اختر 6 فئات بالضبط (أو اضغط «6 فئات عشوائية»)'
              : isTeam
                ? 'كل فريق يحتاج لاعب واحد على الأقل'
                : `تحتاجون ${state.rules?.minPlayers ?? 2} لاعبين على الأقل`}
          </Text>
        ) : null}
      </Card>

      {/* Night Champion */}
      {state.night?.standings?.length ? (
        <Card>
          <View style={styles.rowBetween}>
            <Text style={styles.h2}>بطل السهرة</Text>
            <Button size="sm" variant="ghost" title="صفّر" onPress={() => act('host:night-reset', {})} />
          </View>
          <StandingsList
            rows={state.night.standings.slice(0, 6).map((r: any) => ({
              id: r.id,
              name: r.name,
              score: r.points,
              rank: r.rank,
            }))}
            showGain={false}
          />
          <Button
            title="أعلن بطل السهرة"
            variant="primary"
            icon="trophy"
            onPress={() => act('host:night-crown', { on: true })}
          />
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  centerCard: { alignItems: 'center', gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowGap: { flexDirection: 'row', gap: 8 },
  h2: { fontFamily: FONTS.bold, fontSize: 17, color: COLORS.text },
  label: { fontFamily: FONTS.bold, fontSize: 14, color: COLORS.muted },
  qrBox: { padding: 12, backgroundColor: '#fff', borderRadius: 16 },
  codeLabel: { fontFamily: FONTS.medium, fontSize: 13, color: COLORS.muted },
  bigCode: { fontFamily: FONTS.extraBold, fontSize: 40, color: COLORS.accent, letterSpacing: 6 },
  gameGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  gameChip: {
    minHeight: 48, flexBasis: 135, flexGrow: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  gameThumb: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#150c2c',
  },
  gameChipText: { flexShrink: 1, textAlign: 'right', fontFamily: FONTS.bold, fontSize: 14, color: COLORS.text },
  teamsRow: { flexDirection: 'row', gap: 10 },
  teamCol: { flex: 1, borderRadius: 14, padding: 10, gap: 6 },
  teamTitle: { fontFamily: FONTS.bold, fontSize: 14, color: '#fff', textAlign: 'center', marginBottom: 4 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  playerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 10,
  },
  playerName: { fontFamily: FONTS.bold, fontSize: 14, color: COLORS.text },
  empty: { fontFamily: FONTS.regular, fontSize: 13, color: COLORS.muted, textAlign: 'center' },
  settingBlock: { gap: 8 },
  catChip: {
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  catText: { fontFamily: FONTS.bold, fontSize: 13, color: COLORS.text },
  hint: { fontFamily: FONTS.medium, fontSize: 13, color: COLORS.muted, textAlign: 'center' },
});
