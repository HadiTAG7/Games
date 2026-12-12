import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, Pill, TeamScoreboard, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { otherTeam, resolveMediaUrl, teamLabel } from '../../lib/format';
import { LettersBoardView } from '../player/LettersPlayer';
import { DualClocks } from '../player/TimePlayer';
import { HostGameProps } from './HostLobby';

/* ---------- 8. «حروف» Host ---------- */
export function LettersHost({ state, act }: HostGameProps) {
  const [showAns, setShowAns] = useState(true);
  const { phase, current } = state;
  const names = state.settings?.teamNames;
  const auto = state.settings?.judge === 'auto';
  const send = (ev: string, p: Record<string, any> = {}) => act(ev, { ...p, step: state.step });

  if (phase === 'pick') {
    return (
      <View style={styles.wrap}>
        <TeamScoreboard score={state.score} teamNames={names} />
        <Banner
          kind="info"
          text={
            auto
              ? `دور ${teamLabel(state.picker, names)}: اختاروا حرف من جوالكم`
              : `دور ${teamLabel(state.picker, names)}: اضغط الحرف اللي يختارونه`
          }
        />
        <LettersBoardView board={state.board} onPick={(cell) => send('host:hr-pick', { cell })} />
        {state.canUndo ? <Button title="تراجع عن آخر حكم" variant="ghost" onPress={() => send('host:hr-undo')} /> : null}
      </View>
    );
  }

  if (phase === 'question' || phase === 'answer' || phase === 'missed') {
    const openTeams = (['red', 'blue'] as const).filter((t) => !(current?.locked ?? []).includes(t));
    return (
      <View style={styles.wrap}>
        <TeamScoreboard score={state.score} teamNames={names} />
        <Card style={styles.centerCard}>
          <Pill text={`حرف ${current.letter}`} color={COLORS.accent} />
          <Text style={styles.question}>{current.question}</Text>
          {current.answer ? (
            <Pressable onPress={() => setShowAns((v) => !v)} style={styles.ansBox}>
              <Text style={styles.muted}>{showAns || phase === 'missed' ? 'الجواب' : 'الجواب مخفي (اضغط للكشف)'}</Text>
              {showAns || phase === 'missed' ? <Text style={styles.ansText}>{current.answer}</Text> : null}
            </Pressable>
          ) : null}
        </Card>

        {phase === 'answer' ? (
          <>
            <Banner
              kind="good"
              text={
                auto
                  ? `${current.buzz?.name || teamLabel(current.buzz?.team, names)} يكتب جوابه من جواله…`
                  : `${current.buzz?.name || teamLabel(current.buzz?.team, names)} ضغط أول!`
              }
            />
            <TimerBadge endsAt={current.buzz?.endsAt} />
            {!auto ? (
              <View style={styles.rowGap}>
                <Button title="صح" variant="good" size="lg" onPress={() => send('host:hr-judge', { correct: true })} style={{ flex: 1 }} />
                <Button title="غلط" variant="danger" size="lg" onPress={() => send('host:hr-judge', { correct: false })} style={{ flex: 1 }} />
              </View>
            ) : null}
          </>
        ) : phase === 'missed' ? (
          <View style={styles.rowGap}>
            <Button title="سؤال ثاني" variant="primary" onPress={() => send('host:hr-new')} style={{ flex: 1 }} />
            <Button title="رجوع للحروف" variant="ghost" onPress={() => send('host:hr-release')} style={{ flex: 1 }} />
          </View>
        ) : (
          <>
            {!auto ? (
              <View style={styles.rowGap}>
                {openTeams.map((t) => (
                  <Button
                    key={t}
                    size="sm"
                    variant={t === 'red' ? 'red' : 'blue'}
                    title={`${teamLabel(t, names)} ضغط`}
                    onPress={() => send('host:hr-buzz', { team: t })}
                    style={{ flex: 1 }}
                  />
                ))}
              </View>
            ) : null}
            <View style={styles.rowGap}>
              <Button size="sm" title="سؤال ثاني" variant="ghost" onPress={() => send('host:hr-new')} style={{ flex: 1 }} />
              <Button size="sm" title="رجوع للحروف" variant="ghost" onPress={() => send('host:hr-release')} style={{ flex: 1 }} />
            </View>
          </>
        )}
      </View>
    );
  }

  if (phase === 'roundOver') {
    return (
      <View style={styles.wrap}>
        <Banner kind="good" text={`فاز ${teamLabel(state.result?.winner, names)} بالجولة!`} />
        <TeamScoreboard score={state.score} teamNames={names} />
        <Button title={state.matchWinner ? 'النتيجة النهائية' : 'الجولة الجاية'} variant="primary" size="lg" onPress={() => send('host:hr-next')} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <TeamScoreboard score={state.score} teamNames={names} />
      <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
    </View>
  );
}

/* ---------- 9. «فاميلي فيود» Host ---------- */
export function FeudHost({ state, act }: HostGameProps) {
  const [peek, setPeek] = useState(false);
  const { phase, round, fast } = state;
  const names = state.settings?.teamNames;
  const send = (ev: string, p: Record<string, any> = {}) => act(ev, { ...p, step: state.step });

  if (phase === 'fastSetup') {
    return (
      <View style={styles.wrap}>
        <TeamScoreboard score={state.score} teamNames={names} />
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>المال السريع</Text>
          <Text style={styles.muted}>{teamLabel(fast.team, names)} يحاولون يجمعون {fast.target} نقطة</Text>
        </Card>
        <Button title="ابدأ وقت اللاعب الأول" variant="primary" size="lg" onPress={() => send('host:ff-fast-start')} />
      </View>
    );
  }

  if (phase === 'fast' || phase === 'fastReview') {
    const done = fast.shown?.[fast.stage] >= (state.rules?.fastQuestions ?? 5);
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>المال السريع</Text>
          {phase === 'fast' ? <TimerBadge endsAt={fast.endsAt} /> : null}
          <Pill text={`المجموع: ${fast.shownTotal ?? 0} / ${fast.target}`} color={COLORS.accent} />
        </Card>
        {phase === 'fastReview' ? (
          <Button
            title={!done ? 'اكشف الجواب التالي' : fast.stage === 0 ? 'ابدأ وقت اللاعب الثاني' : 'النتيجة'}
            variant="primary"
            size="lg"
            onPress={() => send(!done || fast.stage !== 0 ? 'host:next' : 'host:ff-fast-start')}
          />
        ) : null}
      </View>
    );
  }

  if (phase === 'final') {
    return (
      <View style={styles.wrap}>
        <TeamScoreboard score={state.score} teamNames={names} />
        <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
      </View>
    );
  }

  const canOpen = ['faceoff', 'play', 'steal'].includes(phase) && (phase !== 'faceoff' || Boolean(round.faceoff?.turn));

  return (
    <View style={styles.wrap}>
      <TeamScoreboard score={state.score} teamNames={names} />
      <Text style={styles.question}>{round.q}</Text>
      <View style={styles.rowBetween}>
        <Pill text={`المجموع: ${round.pot}`} color={COLORS.accent} />
        <Pill text={`أخطاء: ${'✕'.repeat(round.strikes) || '—'}`} color={COLORS.bad} />
      </View>

      <View style={{ gap: 6 }}>
        {(round.slots ?? []).map((slot: any, idx: number) => (
          <Pressable
            key={idx}
            disabled={!canOpen || slot.open}
            onPress={() => send('host:ff-reveal', { slot: idx })}
            style={[styles.slot, slot.open ? styles.slotOpen : null, canOpen && !slot.open ? styles.slotTap : null]}
          >
            <Text style={styles.slotRank}>{idx + 1}</Text>
            <Text style={styles.slotText}>{slot.open || peek || phase === 'roundOver' ? slot.a : '• • • • •'}</Text>
            <Text style={styles.slotPts}>{slot.open || peek || phase === 'roundOver' ? slot.points : ''}</Text>
          </Pressable>
        ))}
      </View>

      {phase === 'faceoff' && !round.faceoff?.turn ? (
        <View style={styles.rowGap}>
          <Button title={`${teamLabel('red', names)} سبق`} variant="red" onPress={() => send('host:ff-buzz', { team: 'red' })} style={{ flex: 1 }} />
          <Button title={`${teamLabel('blue', names)} سبق`} variant="blue" onPress={() => send('host:ff-buzz', { team: 'blue' })} style={{ flex: 1 }} />
        </View>
      ) : phase === 'choose' ? (
        <View style={styles.rowGap}>
          <Button title="يلعبون" variant="primary" onPress={() => send('host:ff-choose', { play: true })} style={{ flex: 1 }} />
          <Button title="يمررون" variant="ghost" onPress={() => send('host:ff-choose', { play: false })} style={{ flex: 1 }} />
        </View>
      ) : phase === 'roundOver' ? (
        <Button title="التالي" variant="primary" size="lg" onPress={() => send('host:next')} />
      ) : (
        <View style={styles.rowGap}>
          <Button title="غلط / مو موجود" variant="danger" onPress={() => send('host:ff-miss')} style={{ flex: 1 }} />
          {round.canUndo ? <Button title="تراجع" variant="ghost" onPress={() => send('host:ff-undo')} /> : null}
        </View>
      )}

      <Button
        size="sm"
        variant="ghost"
        icon={peek ? 'eye-off-outline' : 'eye-outline'}
        title={peek ? 'أخفِ الأجوبة' : 'أظهر الأجوبة للمضيف'}
        onPress={() => setPeek((v) => !v)}
      />
    </View>
  );
}

/* ---------- 10. «سين جيم» Host ---------- */
export function SeenHost({ state, act, serverUrl }: HostGameProps) {
  const [showAns, setShowAns] = useState(true);
  const { phase, current } = state;
  const names = state.settings?.teamNames;
  const send = (ev: string, p: Record<string, any> = {}) => act(ev, { ...p, step: state.step });

  if (phase === 'board') {
    return (
      <View style={styles.wrap}>
        <TeamScoreboard score={state.score} teamNames={names} />
        <Banner kind="info" text={`دور ${teamLabel(state.turn, names)}: اختر السؤال`} />
        {(state.board ?? []).map((cat: any) => (
          <Card key={cat.category.id} style={{ padding: 12 }}>
            <Text style={styles.h2}>{cat.category.name}</Text>
            <View style={styles.rowWrap}>
              {cat.tiles.map((t: any) => (
                <Button
                  key={t.id}
                  size="sm"
                  title={String(t.value)}
                  disabled={Boolean(t.wonBy)}
                  onPress={() => send('host:sj-pick', { tileId: t.id })}
                />
              ))}
            </View>
          </Card>
        ))}
      </View>
    );
  }

  if (phase === 'picked') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>{current.category?.name}</Text>
          <Text style={styles.bigVal}>{current.value}</Text>
          <Text style={styles.h2}>{teamLabel(current.team, names)}</Text>
        </Card>
        <View style={styles.rowGap}>
          <Button title="الحفرة" size="sm" onPress={() => send('host:sj-lifeline', { name: 'pit' })} style={{ flex: 1 }} />
          <Button title="دبل ×2" size="sm" onPress={() => send('host:sj-lifeline', { name: 'double' })} style={{ flex: 1 }} />
        </View>
        <Button title="اعرض السؤال" variant="primary" size="lg" onPress={() => send('host:sj-show')} />
        <Button title="اختاروا سؤال ثاني" variant="ghost" onPress={() => send('host:sj-cancel')} />
      </View>
    );
  }

  if (phase === 'question' || phase === 'steal') {
    const image = resolveMediaUrl(serverUrl, current.question?.img);
    const active = phase === 'steal' ? otherTeam(current.team) : current.team;
    return (
      <View style={styles.wrap}>
        <Banner kind="info" text={phase === 'steal' ? `فرصة سرقة لـ${teamLabel(active, names)}` : `${teamLabel(active, names)} يجاوب`} />
        <TimerBadge endsAt={current.endsAt} />
        <Card style={styles.centerCard}>
          {image && <Image source={{ uri: image }} style={styles.cardImg} resizeMode="contain" />}
          <Text style={styles.question}>{typeof current.question === 'string' ? current.question : current.question?.q}</Text>
          <Pressable onPress={() => setShowAns((v) => !v)} style={styles.ansBox}>
            <Text style={styles.muted}>{showAns ? 'الجواب' : 'اضغط لكشف الجواب'}</Text>
            {showAns ? <Text style={styles.ansText}>{current.answer}</Text> : null}
          </Pressable>
        </Card>
        <View style={styles.rowGap}>
          <Button title="صح" variant="good" size="lg" onPress={() => send('host:sj-judge', { correct: true })} style={{ flex: 1 }} />
          <Button title="غلط" variant="danger" size="lg" onPress={() => send('host:sj-judge', { correct: false })} style={{ flex: 1 }} />
        </View>
      </View>
    );
  }

  if (phase === 'reveal') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>الجواب</Text>
          <Text style={styles.ansText}>{current.answer}</Text>
        </Card>
        <TeamScoreboard score={state.score} teamNames={names} />
        <Button title={state.tilesLeft ? 'رجوع للوحة' : 'النتيجة النهائية'} variant="primary" size="lg" onPress={() => send('host:sj-next')} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <TeamScoreboard score={state.score} teamNames={names} />
      <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
    </View>
  );
}

/* ---------- 11. «تحدي الوقت» Host ---------- */
export function TimeHost({ state, act, serverUrl }: HostGameProps) {
  const [showAns, setShowAns] = useState(true);
  const { phase, round } = state;
  const names = state.settings?.teamNames;
  const judge = (ev: string) => act(ev, { step: round?.step });

  if (phase === 'wheel') {
    return (
      <View style={styles.wrap}>
        <TeamScoreboard score={state.score} teamNames={names} />
        <Card style={styles.centerCard}>
          <Ionicons name="sync-circle-outline" size={50} color="#ff8a3d" />
          <Text style={styles.h1}>الجولة {state.roundNumber + 1}</Text>
          <Pill text={`${state.duel?.red?.name ?? 'أحمر'} ضد ${state.duel?.blue?.name ?? 'أزرق'}`} />
        </Card>
        <Button title="دوّر العجلة" variant="primary" size="lg" onPress={() => act('host:tc-spin', {})} />
      </View>
    );
  }

  if (phase === 'ready') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>الفئة</Text>
          <Text style={styles.h1}>{round.category?.name}</Text>
        </Card>
        <Button title="ابدأ الوقت" variant="primary" size="lg" onPress={() => act('host:tc-go', {})} />
        <Button title="دوّر مرة ثانية" variant="ghost" onPress={() => act('host:tc-spin', {})} />
      </View>
    );
  }

  if (phase === 'playing') {
    const imgUrl = round.card?.img ? resolveMediaUrl(serverUrl, round.card.img) : null;
    return (
      <View style={styles.wrap}>
        <DualClocks round={round} teamNames={names} />
        <Card style={styles.centerCard}>
          <Pill text={`${round.category?.name} · صورة ${round.cardNumber}`} />
          {imgUrl ? (
            <Image source={{ uri: imgUrl }} style={styles.cardImg} resizeMode="contain" />
          ) : (
            <Text style={styles.bigVal}>{round.card?.face || '—'}</Text>
          )}
          <Pressable onPress={() => setShowAns((v) => !v)} style={styles.ansBox}>
            <Text style={styles.muted}>{showAns ? 'الجواب' : 'اضغط لكشف الجواب'}</Text>
            {showAns ? <Text style={styles.ansText}>{round.card?.answer}</Text> : null}
          </Pressable>
        </Card>
        <View style={styles.rowGap}>
          <Button title="صح" variant="good" size="lg" disabled={round.paused} onPress={() => judge('host:tc-correct')} style={{ flex: 1 }} />
          <Button title="تخطي" variant="danger" size="lg" disabled={round.paused} onPress={() => judge('host:tc-skip')} style={{ flex: 1 }} />
        </View>
        <View style={styles.rowGap}>
          <Button
            size="sm"
            title={round.paused ? 'كمّل' : 'إيقاف'}
            onPress={() => judge(round.paused ? 'host:tc-resume' : 'host:tc-pause')}
            style={{ flex: 1 }}
          />
          {round.canUndo ? <Button size="sm" title="تراجع" variant="ghost" onPress={() => judge('host:tc-undo')} /> : null}
          <Button size="sm" title="استبعد" variant="ghost" onPress={() => judge('host:tc-exclude')} />
        </View>
      </View>
    );
  }

  if (phase === 'roundOver') {
    return (
      <View style={styles.wrap}>
        <Banner kind="good" text={round.result?.winner ? `فاز ${teamLabel(round.result.winner, names)}` : 'تعادل'} />
        <TeamScoreboard score={state.score} teamNames={names} />
        <Button title={state.matchWinner ? 'النتيجة النهائية' : 'الجولة الجاية'} variant="primary" size="lg" onPress={() => act('host:next', {})} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <TeamScoreboard score={state.score} teamNames={names} />
      <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  centerCard: { alignItems: 'center', gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowGap: { flexDirection: 'row', gap: 8 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  h1: { fontFamily: FONTS.extraBold, fontSize: 22, color: COLORS.text, textAlign: 'center' },
  h2: { fontFamily: FONTS.bold, fontSize: 16, color: COLORS.text },
  bigVal: { fontFamily: FONTS.extraBold, fontSize: 38, color: COLORS.accent },
  question: { fontFamily: FONTS.extraBold, fontSize: 20, color: COLORS.text, textAlign: 'center', lineHeight: 30 },
  muted: { fontFamily: FONTS.medium, fontSize: 13, color: COLORS.muted, textAlign: 'center' },
  ansBox: {
    width: '100%',
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(47,224,160,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(47,224,160,0.35)',
    alignItems: 'center',
    gap: 4,
  },
  ansText: { fontFamily: FONTS.extraBold, fontSize: 20, color: COLORS.good, textAlign: 'center' },
  slot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  slotOpen: { backgroundColor: 'rgba(255,210,63,0.18)', borderColor: COLORS.accent },
  slotTap: { borderColor: COLORS.good },
  slotRank: { fontFamily: FONTS.extraBold, fontSize: 14, color: COLORS.accent, width: 26 },
  slotText: { flex: 1, fontFamily: FONTS.bold, fontSize: 15, color: COLORS.text, textAlign: 'right' },
  slotPts: { fontFamily: FONTS.extraBold, fontSize: 14, color: COLORS.good },
  cardImg: { width: '100%', height: 190, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.2)' },
});
