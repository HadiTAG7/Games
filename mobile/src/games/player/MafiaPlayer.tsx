import React from 'react';
import { StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, Pill, SecretHoldCard, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { MAFIA_ROLES, mafiaWinnerText } from '../../lib/format';
import { PlayerGameProps } from './Top10Player';

const NIGHT_PROMPTS: Record<string, string> = {
  mafia: 'اختاروا ضحية الليلة',
  silencer: 'مين تسكّت الليلة؟ ما يتكلم ولا يصوّت بكرة',
  doctor: 'مين تنقذ الليلة؟',
  police: 'مين تسأل عنه؟',
  sniper: 'تطلق على أحد؟',
  mayor: 'مين تشك فيه؟',
  jester: 'مين تشك فيه؟',
  citizen: 'مين تشك فيه؟',
};

export function MafiaPlayer({ state, emit, toast }: PlayerGameProps) {
  const { me, phase } = state;
  const hushed = (state.players ?? []).find((p: any) => p.alive && p.silenced);
  const hushedBanner = me.silenced ? (
    <Banner kind="bad" text="مافيا التسكيت سكّتك اليوم: لا تتكلم، وما تقدر تصوّت" />
  ) : hushed ? (
    <Banner kind="info" text={`${hushed.name} مسكّت اليوم: لا كلام ولا تصويت`} />
  ) : null;

  const roleCard = () => {
    const info = MAFIA_ROLES[me.role] ?? MAFIA_ROLES.citizen;
    return (
      <SecretHoldCard coverTitle="اضغط مطولاً عشان تشوف دورك" holdToReveal>
        <Ionicons name={(info.icon as any) || 'person-outline'} size={38} color={COLORS.accent} />
        <Text style={styles.word}>{info.name}</Text>
        <Text style={styles.muted}>{info.goal}</Text>
        {me.team?.length ? (
          <Text style={styles.sub}>ربعك: {me.team.map((t: any) => t.name).join(' · ')}</Text>
        ) : null}
        {me.checks?.length ? (
          <Text style={styles.sub}>
            {me.checks.map((c: any) => `${c.name}: ${c.mafia ? 'مافيا' : 'مو مافيا'}`).join(' · ')}
          </Text>
        ) : null}
      </SecretHoldCard>
    );
  };

  if (phase === 'lobby') {
    return (
      <Card style={styles.centerCard}>
        <Ionicons name="moon-outline" size={44} color="#ef4444" />
        <Text style={styles.h1}>أهلاً {me.name}</Text>
        <Text style={styles.muted}>انتظر المضيف يوزّع الأدوار…</Text>
      </Card>
    );
  }

  if (phase !== 'final' && !me.inGame) {
    return (
      <Card style={styles.centerCard}>
        <Text style={styles.h1}>دخلت واللعبة شغّالة</Text>
        <Text style={styles.muted}>تابع من الشاشة، وتلعب معهم من اللعبة الجاية.</Text>
      </Card>
    );
  }

  if (phase !== 'final' && !me.alive) {
    return (
      <View style={styles.wrap}>
        <Banner kind="bad" text="طلعت من اللعبة — تقدر تشوف الأدوار بس لا تتكلم!" />
        <View style={styles.grid}>
          {(state.players ?? []).map((p: any) => (
            <Pill
              key={p.id}
              text={`${p.name}${p.role ? ` (${MAFIA_ROLES[p.role]?.name ?? p.role})` : ''}`}
              color={p.alive ? COLORS.text : COLORS.muted}
            />
          ))}
        </View>
      </View>
    );
  }

  if (phase === 'roles') {
    return (
      <View style={styles.wrap}>
        {roleCard()}
        <Text style={styles.muted}>شوف دورك وخلّه سر. المضيف بيبدأ الليل.</Text>
      </View>
    );
  }

  if (phase === 'night') {
    // A mafia kills, silences, or both (once the silencer or the killers are out); a sniper without a bullet just guesses.
    let role = me.role;
    if (role === 'sniper' && me.bulletUsed) role = 'citizen';
    if (role === 'mafia' || role === 'silencer') role = me.killing ? 'mafia' : 'silencer';
    const both = role === 'mafia' && me.silencing;
    const others = (state.players ?? []).filter((p: any) => p.alive && (p.id !== me.id || role === 'doctor'));
    const choices = others.filter((p: any) => !((role === 'mafia' || role === 'silencer') && me.team?.some((t: any) => t.id === p.id)));
    const policeDone = me.role === 'police' && me.picked;
    const lastCheck = policeDone ? me.checks?.[me.checks.length - 1] : null;
    const isTeamMafia = role === 'mafia' && me.plan?.team;

    return (
      <View style={styles.wrap}>
        <Text style={styles.h1}>الليلة {state.dayNumber}</Text>
        <TimerBadge endsAt={state.endsAt} />
        <Text style={styles.sub}>{NIGHT_PROMPTS[role] ?? 'اختر'}</Text>
        {both ? <Banner kind="info" text="الليلة تقتل وتسكّت بعد" /> : null}

        {isTeamMafia && me.plan ? (
          <Card>
            {me.plan.locked ? (
              <Banner kind="good" text={`اتفقتوا: الضحية ${me.plan.agreed.name}`} />
            ) : me.plan.agreed && me.pick === me.plan.agreed.id && !me.plan.confirmed ? (
              <Button
                title={`اعتمد ${me.plan.agreed.name}`}
                variant="danger"
                size="lg"
                onPress={async () => {
                  const res = await emit('player:mf-confirm', {});
                  if (!res.ok) toast(res.error || 'خطأ');
                }}
              />
            ) : (
              <Text style={styles.muted}>أشّروا كلكم على نفس الشخص وبعدها اعتمدوا</Text>
            )}
          </Card>
        ) : null}

        {lastCheck ? (
          <Banner kind={lastCheck.mafia ? 'bad' : 'good'} text={`${lastCheck.name}: ${lastCheck.mafia ? 'مافيا!' : 'مو مافيا'}`} />
        ) : null}

        {!policeDone ? (
          <View style={styles.grid}>
            {choices.map((p: any) => (
              <Button
                key={p.id}
                title={p.id === me.id ? 'نفسي' : p.name}
                variant={me.pick === p.id ? 'primary' : 'default'}
                accent="#ef4444"
                disabled={(role === 'doctor' && p.id === me.lastSaved) || (role === 'silencer' && p.id === me.lastSilenced)}
                onPress={async () => {
                  const res = await emit('player:mf-pick', { target: p.id });
                  if (!res.ok) toast(res.error || 'خطأ');
                }}
                style={{ width: '48%' }}
              />
            ))}
          </View>
        ) : null}

        {both ? (
          <Card>
            <Text style={styles.sub}>وتسكّت مين؟ ما يتكلم ولا يصوّت بكرة</Text>
            <View style={styles.grid}>
              {choices.map((p: any) => (
                <Button
                  key={p.id}
                  title={p.name}
                  variant={me.hush?.id === p.id ? 'primary' : 'default'}
                  accent="#fbbf24"
                  disabled={p.id === me.lastSilenced}
                  onPress={async () => {
                    const res = await emit('player:mf-hush', { target: p.id });
                    if (!res.ok) toast(res.error || 'خطأ');
                  }}
                  style={{ width: '48%' }}
                />
              ))}
            </View>
          </Card>
        ) : null}

        {role === 'sniper' ? (
          <Button
            title="خلّ الطلقة لليلة ثانية"
            variant={me.picked && me.pick === null ? 'primary' : 'ghost'}
            onPress={async () => {
              const res = await emit('player:mf-pick', { target: null });
              if (!res.ok) toast(res.error || 'خطأ');
            }}
          />
        ) : null}
        {roleCard()}
      </View>
    );
  }

  if (phase === 'vote') {
    const choices = (state.players ?? []).filter((p: any) => p.alive && p.id !== me.id);
    const voters = (state.players ?? []).filter((p: any) => p.alive && !p.silenced).length;
    if (me.silenced) {
      return (
        <View style={styles.wrap}>
          <Text style={styles.h1}>التصويت</Text>
          {hushedBanner}
          <Text style={styles.muted}>صوّت {state.voted?.length ?? 0} من {voters}</Text>
          {roleCard()}
        </View>
      );
    }
    return (
      <View style={styles.wrap}>
        <Text style={styles.h1}>مين يطلع؟</Text>
        {hushedBanner}
        {me.role === 'mayor' ? <Banner kind="info" text="أنت العمدة — صوتك ينحسب بصوتين" /> : null}
        <View style={styles.grid}>
          {choices.map((p: any) => (
            <Button
              key={p.id}
              title={p.name}
              variant={me.vote === p.id ? 'danger' : 'default'}
              onPress={async () => {
                const res = await emit('player:mf-vote', { target: p.id });
                if (!res.ok) toast(res.error || 'خطأ');
              }}
              style={{ width: '48%' }}
            />
          ))}
        </View>
        <Button
          title="ما نطلّع أحد"
          variant={me.vote === 'none' ? 'primary' : 'ghost'}
          onPress={async () => {
            const res = await emit('player:mf-vote', { target: 'none' });
            if (!res.ok) toast(res.error || 'خطأ');
          }}
        />
        <Text style={styles.muted}>صوّت {state.voted?.length ?? 0} من {voters}</Text>
        {roleCard()}
      </View>
    );
  }

  if (phase === 'morning' || phase === 'discuss' || phase === 'verdict') {
    return (
      <View style={styles.wrap}>
        <Text style={styles.h1}>
          {phase === 'morning' ? 'صباح الخير' : phase === 'discuss' ? 'تناقشوا!' : 'نتيجة التصويت'}
        </Text>
        {state.endsAt ? <TimerBadge endsAt={state.endsAt} /> : null}
        {state.announcement?.text ? <Banner kind="info" text={state.announcement.text} /> : null}
        {state.winner ? <Banner kind="good" text={mafiaWinnerText(state.winner)} /> : null}
        {phase !== 'verdict' && (!state.story || state.story.told) ? hushedBanner : null}
        {roleCard()}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Card style={styles.centerCard}>
        <Ionicons name="trophy" size={50} color={COLORS.accent} />
        <Text style={styles.h1}>{mafiaWinnerText(state.winner)}</Text>
        {me.role ? <Text style={styles.sub}>دورك كان: {MAFIA_ROLES[me.role]?.name ?? me.role}</Text> : null}
      </Card>
      <Card>
        <Text style={styles.h2}>الأدوار كانت</Text>
        {(state.players ?? []).map((p: any) => (
          <View key={p.id} style={styles.roleRow}>
            <Text style={styles.roleName}>{p.name}</Text>
            <Pill text={MAFIA_ROLES[p.role]?.name ?? p.role} />
          </View>
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  centerCard: { alignItems: 'center', gap: 10 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 24, color: COLORS.text, textAlign: 'center' },
  h2: { fontFamily: FONTS.bold, fontSize: 17, color: COLORS.text },
  sub: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.accent, textAlign: 'center' },
  word: { fontFamily: FONTS.extraBold, fontSize: 26, color: COLORS.accent, textAlign: 'center' },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  roleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  roleName: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.text },
});
