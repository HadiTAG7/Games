import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { RoomText as Text } from '../../components/Majlis';
import { HerdReading } from '../../components/HerdReading';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Card, Pill, StandingsList, TimerBadge } from '../../components/UI';
import { COLORS, FONTS } from '../../theme';
import { MAFIA_ROLES, mafiaWinnerText, T10_LIFELINES } from '../../lib/format';
import { HostGameProps } from './HostLobby';

/* ---------- 1. «عدّدها» Host ---------- */
export function Top10Host({ state, act }: HostGameProps) {
  const [peek, setPeek] = useState(false);
  const { round, phase } = state;
  const hostMode = state.settings?.judge === 'host';
  const showAnswers = hostMode && peek;
  const send = (ev: string, p: Record<string, any> = {}) => act(ev, { ...p, step: state.step });

  if (phase === 'final') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Ionicons name="trophy" size={50} color={COLORS.accent} />
          <Text style={styles.h1}>النتيجة النهائية</Text>
        </Card>
        <StandingsList rows={state.standings} showGain={false} />
        <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.rowBetween}>
        <Pill text={round.category} color="#2fe0a0" />
        <Pill text={`${round.revealedCount}/10`} />
        {phase === 'playing' ? <TimerBadge endsAt={round.endsAt} /> : null}
      </View>
      <Text style={styles.question}>{round.q}</Text>

      {phase === 'playing' && round.current ? (
        <Banner
          kind="info"
          text={`الدور على: ${round.current.name}${round.doubleActive ? ' (×2)' : ''}`}
        />
      ) : null}

      {round.activeHint && hostMode ? (
        <Banner kind="info" text={`تلميح #${round.activeHint.rank}: ${round.activeHint.hint}`} />
      ) : null}

      {/* Top 10 slots (clickable to judge in host mode when peeking) */}
      <View style={{ gap: 6 }}>
        {(round.slots ?? []).map((slot: any, idx: number) => {
          const canTap = phase === 'playing' && hostMode && showAnswers && !slot.revealed;
          return (
            <Pressable
              key={slot.rank}
              disabled={!canTap}
              onPress={() => send('host:t10-reveal', { slot: idx })}
              style={[styles.slot, slot.revealed ? styles.slotOpen : null, canTap ? styles.slotTap : null]}
            >
              <Text style={styles.slotRank}>#{slot.rank}</Text>
              <Text style={styles.slotText}>
                {slot.revealed || showAnswers || phase === 'roundOver' ? slot.text : '• • • • •'}
              </Text>
              <Text style={styles.slotPts}>{slot.points}</Text>
            </Pressable>
          );
        })}
      </View>

      {round.traps?.length ? (
        <Card>
          <Text style={styles.h2}>الفخوخ</Text>
          <View style={styles.rowWrap}>
            {round.traps.map((t: any, idx: number) => {
              const canTap = phase === 'playing' && hostMode && showAnswers && !t.revealed;
              return (
                <Button
                  key={idx}
                  size="sm"
                  variant={t.revealed ? 'danger' : 'default'}
                  disabled={!canTap}
                  title={t.revealed || showAnswers || phase === 'roundOver' ? t.text : `فخ ${idx + 1}`}
                  onPress={() => send('host:t10-trap', { trap: idx })}
                />
              );
            })}
          </View>
        </Card>
      ) : null}

      {phase === 'playing' ? (
        <>
          {hostMode && round.current ? (
            <View style={styles.rowGap}>
              {(state.rules?.lifelines ?? ['hint', 'trap', 'double']).map((id: string) => (
                <Button
                  key={id}
                  size="sm"
                  title={T10_LIFELINES[id]?.name ?? id}
                  onPress={() => send('host:t10-lifeline', { name: id })}
                  style={{ flex: 1 }}
                />
              ))}
            </View>
          ) : null}
          <View style={styles.rowGap}>
            <Button
              title={hostMode ? 'خطأ' : 'تخطي الدور'}
              variant="danger"
              onPress={() => send('host:t10-miss')}
              style={{ flex: 1 }}
            />
            {round.canUndo ? (
              <Button title="تراجع" variant="ghost" onPress={() => send('host:t10-undo')} />
            ) : null}
            <Button title="أنهِ الجولة" variant="ghost" onPress={() => send('host:t10-end-round')} />
          </View>
          {hostMode ? (
            <Button
              size="sm"
              variant="ghost"
              icon={peek ? 'eye-off-outline' : 'eye-outline'}
              title={peek ? 'أخفِ الأجوبة' : 'اكشف الأجوبة للمضيف'}
              onPress={() => setPeek((v) => !v)}
            />
          ) : null}
        </>
      ) : (
        <>
          <StandingsList rows={state.standings} />
          <Button
            title={state.roundNumber >= state.totalRounds ? 'النتيجة النهائية' : 'الجولة الجاية'}
            variant="primary"
            size="lg"
            onPress={() => send('host:next')}
          />
        </>
      )}
    </View>
  );
}

/* ---------- 2. «عقلية القطيع» Host ---------- */
export function HerdHost({ state, act }: HostGameProps) {
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const { phase } = state;

  if (phase === 'question') {
    return (
      <View style={styles.wrap}>
        <TimerBadge endsAt={state.endsAt} />
        <Card style={styles.centerCard}>
          <Text style={styles.question}>{state.question}</Text>
          <Pill text={`جاوب ${state.answeredCount} من ${state.playerCount}`} />
        </Card>
        <View style={styles.rowWrap}>
          {(state.players ?? []).map((p: any) => (
            <Pill key={p.id} text={`${p.answered ? '✓ ' : '… '}${p.name}`} color={p.answered ? COLORS.good : COLORS.muted} />
          ))}
        </View>
        <Button title="اكشف الأجوبة" variant="primary" size="lg" onPress={() => act('host:reveal', {})} />
      </View>
    );
  }

  if (phase === 'reveal') {
    const vote = state.vote;
    return (
      <View style={styles.wrap}>
        <Text style={styles.question}>{state.question}</Text>
        <HerdReading reading={state.reading} />
        {vote ? (
          <Card>
            <Text style={styles.h2}>تصويت على «{vote.text}»</Text>
            {vote.status === 'tie' ? (
              <View style={styles.rowGap}>
                <Button title="اقبله" variant="good" onPress={() => act('host:vote-decide', { reject: false })} style={{ flex: 1 }} />
                <Button title="ارفضه" variant="danger" onPress={() => act('host:vote-decide', { reject: true })} style={{ flex: 1 }} />
              </View>
            ) : (
              <View style={styles.rowGap}>
                <Button title="أنهِ التصويت" variant="primary" onPress={() => act('host:vote-end', {})} style={{ flex: 1 }} />
                <Button title="إلغاء" variant="ghost" onPress={() => act('host:vote-cancel', {})} />
              </View>
            )}
          </Card>
        ) : (
          <Text style={styles.muted}>
            {selectedGroup ? 'اضغط مجموعة ثانية لدمجهم معاً' : 'اضغط مجموعتين متشابهة لدمجهم، أو ارفض جواب غلط'}
          </Text>
        )}

        {(state.groups ?? []).map((g: any) => (
          <Pressable
            key={g.id}
            onPress={() => {
              if (vote) return;
              if (!selectedGroup || selectedGroup === g.id) {
                setSelectedGroup(selectedGroup === g.id ? null : g.id);
              } else {
                const to = selectedGroup;
                setSelectedGroup(null);
                act('host:merge', { from: g.id, to });
              }
            }}
          >
            <Card style={[selectedGroup === g.id ? { borderColor: COLORS.accent, borderWidth: 2 } : {}]}>
              <View style={styles.rowBetween}>
                <Text style={styles.h2}>{g.text} ({g.size})</Text>
                {g.rejected ? <Pill text="مرفوض" color={COLORS.bad} /> : null}
              </View>
              <Text style={styles.muted}>{g.members.map((m: any) => `${m.name} (${m.value})`).join(' · ')}</Text>
              {!vote ? (
                <View style={styles.rowGap}>
                  <Button size="sm" variant="ghost" title={g.rejected ? 'اقبله' : 'رفض'} onPress={() => act('host:reject', { groupId: g.id })} />
                  <Button size="sm" variant="ghost" title="تصويت" onPress={() => act('host:vote-start', { groupId: g.id })} />
                </View>
              ) : null}
            </Card>
          </Pressable>
        ))}

        {!vote ? (
          <View style={styles.rowGap}>
            {state.canUndo ? <Button title="تراجع" variant="ghost" onPress={() => act('host:undo', {})} /> : null}
            <Button title="اعتمد النتيجة" variant="primary" size="lg" onPress={() => act('host:confirm', {})} style={{ flex: 1 }} />
          </View>
        ) : null}
      </View>
    );
  }

  if (phase === 'results') {
    return (
      <View style={styles.wrap}>
        <Text style={styles.question}>{state.question}</Text>
        <HerdReading reading={state.reading} />
        <StandingsList rows={state.standings} />
        <Button
          title={state.isLastRound ? 'النتيجة النهائية' : 'السؤال التالي'}
          variant="primary"
          size="lg"
          onPress={() => act('host:next', {})}
        />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Card style={styles.centerCard}>
        <Ionicons name="trophy" size={50} color={COLORS.accent} />
        <Text style={styles.h1}>{state.winners?.join(' و ') || 'انتهت اللعبة'}</Text>
      </Card>
      <StandingsList rows={state.standings} showGain={false} />
      <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
    </View>
  );
}

/* ---------- 3. «برا السالفة» Host ---------- */
export function OutsiderHost({ state, act }: HostGameProps) {
  const { round, phase } = state;
  const send = (ev: string) => act(ev, { step: state.step });

  if (phase === 'roles') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Pill text={round.category?.name} />
          <Text style={styles.h1}>كل واحد يشوف بطاقته في جواله</Text>
        </Card>
        <Button title="يلا نبدأ الأسئلة" variant="primary" size="lg" onPress={() => send('host:os-begin')} />
      </View>
    );
  }
  if (phase === 'asking') {
    const pair = round.pairs[round.askIndex];
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>السؤال {round.askIndex + 1} من {round.pairs.length}</Text>
          <Text style={styles.h1}>{pair.asker.name} يسأل {pair.target.name}</Text>
        </Card>
        <Button title={round.askIndex < round.pairs.length - 1 ? 'اللي بعده' : 'خلصنا الأسئلة'} variant="primary" size="lg" onPress={() => send('host:os-next')} />
        <Button title="خلّونا نصوّت الحين" variant="ghost" onPress={() => send('host:os-vote')} />
      </View>
    );
  }
  if (phase === 'free') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>أسئلة حرة!</Text>
          <TimerBadge endsAt={round.endsAt} />
        </Card>
        <Button title="يلا نصوّت" variant="primary" size="lg" onPress={() => send('host:os-vote')} />
      </View>
    );
  }
  if (phase === 'vote') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>صوّتوا من جوالاتكم</Text>
          <Pill text={`صوّت ${round.voted.length} من ${round.players.length}`} />
        </Card>
        <Button title="اقفل التصويت" variant="primary" size="lg" onPress={() => send('host:os-close')} />
      </View>
    );
  }
  if (phase === 'guess') {
    return (
      <View style={styles.wrap}>
        <Banner kind="info" text={`اللي برا السالفة: ${round.outsiders.map((o: any) => o.name).join(' و ')} يخمّن السالفة…`} />
        <Button title="تخطّى التخمين" variant="ghost" onPress={() => send('host:os-skip-guess')} />
      </View>
    );
  }
  if (phase === 'roundOver') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>السالفة كانت</Text>
          <Text style={styles.h1}>{round.word}</Text>
        </Card>
        <StandingsList rows={state.standings} showGain={false} />
        <Button title={state.roundNumber >= state.totalRounds ? 'النتيجة النهائية' : 'الجولة الجاية'} variant="primary" size="lg" onPress={() => send('host:next')} />
      </View>
    );
  }
  return (
    <View style={styles.wrap}>
      <StandingsList rows={state.standings} showGain={false} />
      <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
    </View>
  );
}

/* ---------- 4. «مين النصاب؟» Host ---------- */
export function ScamHost({ state, act }: HostGameProps) {
  const { round, phase } = state;
  const send = (ev: string, p: Record<string, any> = {}) => act(ev, { ...p, step: state.step });

  if (phase === 'roles') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>كل واحد يشوف بطاقته في جواله</Text>
        </Card>
        <Button title="يلا نبدأ التلميح" variant="primary" size="lg" onPress={() => send('host:sc-begin')} />
      </View>
    );
  }
  if (phase === 'hints') {
    const now = round.order[round.hintIndex];
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>التلميح {round.hintIndex + 1} من {round.order.length}</Text>
          <Text style={styles.h1}>دور {now.name}</Text>
        </Card>
        <Button title="اللي بعده" variant="primary" size="lg" onPress={() => send('host:sc-next')} />
        <Button title="صوّتوا على طول" variant="ghost" onPress={() => send('host:sc-vote')} />
      </View>
    );
  }
  if (phase === 'discuss') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>تناقشوا!</Text>
          <TimerBadge endsAt={round.endsAt} />
        </Card>
        <Button title="يلا نصوّت" variant="primary" size="lg" onPress={() => send('host:sc-vote')} />
      </View>
    );
  }
  if (phase === 'vote') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>صوّتوا من جوالاتكم</Text>
          <Pill text={`جاوب ${round.voted.length} من ${round.order.length}`} />
        </Card>
        <Button title="اقفل التصويت" variant="primary" size="lg" onPress={() => send('host:sc-close')} />
      </View>
    );
  }
  if (phase === 'reveal') {
    return (
      <View style={styles.wrap}>
        <Banner kind="info" text={`النصاب: ${round.impostor?.name}`} />
        <Card>
          <Text style={styles.muted}>مهمته السرية</Text>
          <Text style={styles.h2}>{round.mission?.text}</Text>
        </Card>
        {round.exposed ? (
          <Button title="النصاب يخمّن الكلمة" variant="primary" size="lg" onPress={() => send('host:sc-judge')} />
        ) : (
          <View style={styles.rowGap}>
            <Button title="نفّذها" variant="good" size="lg" onPress={() => send('host:sc-judge', { done: true })} style={{ flex: 1 }} />
            <Button title="ما نفّذها" variant="danger" size="lg" onPress={() => send('host:sc-judge', { done: false })} style={{ flex: 1 }} />
          </View>
        )}
      </View>
    );
  }
  if (phase === 'guess') {
    return (
      <View style={styles.wrap}>
        <Banner kind="info" text={`${round.impostor?.name} يخمّن الكلمة من جواله…`} />
        <Button title="تخطّى التخمين" variant="ghost" onPress={() => send('host:sc-skip-guess')} />
      </View>
    );
  }
  if (phase === 'roundOver') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>الكلمة كانت</Text>
          <Text style={styles.h1}>{round.word}</Text>
        </Card>
        <StandingsList rows={state.standings} showGain={false} />
        <Button title={state.roundNumber >= state.totalRounds ? 'النتيجة النهائية' : 'الجولة الجاية'} variant="primary" size="lg" onPress={() => send('host:next')} />
      </View>
    );
  }
  return (
    <View style={styles.wrap}>
      <StandingsList rows={state.standings} showGain={false} />
      {state.punishment ? (
        <Button title="دوّر دولاب العقاب" variant="danger" onPress={() => send('host:sc-spin')} />
      ) : null}
      <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
    </View>
  );
}

/* ---------- 5. «مافيا» Host ---------- */
export function MafiaHost({ state, act }: HostGameProps) {
  const { phase } = state;
  const send = (ev: string) => act(ev, { step: state.step });
  const told = !state.story || state.story.told;
  const hushedName = (state.players ?? []).find((p: any) => p.alive && p.silenced)?.name;

  if (phase === 'roles') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>كل واحد يشوف دوره في جواله</Text>
        </Card>
        <Button title="ابدأ الليل الأول" variant="primary" size="lg" onPress={() => send('host:mf-night')} />
      </View>
    );
  }
  if (phase === 'night') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>الليلة {state.dayNumber}</Text>
          <TimerBadge endsAt={state.endsAt} />
          <Pill text={`اختار ${state.nightProgress?.acted ?? 0} من ${state.nightProgress?.total ?? 0}`} />
        </Card>
        <Button title="خلّص الليل" variant="primary" size="lg" onPress={() => send('host:mf-end-night')} />
      </View>
    );
  }
  if (phase === 'morning' || phase === 'verdict') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>{phase === 'morning' ? 'صباح الخير!' : 'نتيجة التصويت'}</Text>
          {state.announcement?.text ? <Banner kind="info" text={state.announcement.text} /> : null}
          {state.winner ? <Banner kind="good" text={mafiaWinnerText(state.winner)} /> : null}
          {told && phase === 'morning' && hushedName ? <Banner kind="info" text={`${hushedName} مسكّت اليوم: لا كلام ولا تصويت`} /> : null}
        </Card>
        {!told ? (
          <Button title="تخطّ القصة" variant="ghost" onPress={() => send('host:mf-tell')} />
        ) : state.winner ? (
          <Button title="النتيجة النهائية" variant="primary" size="lg" onPress={() => send('host:next')} />
        ) : phase === 'morning' ? (
          <View style={styles.rowGap}>
            <Button title="ابدأ النقاش" variant="primary" size="lg" onPress={() => send('host:mf-discuss')} style={{ flex: 1 }} />
            <Button title="صوّتوا على طول" variant="ghost" onPress={() => send('host:mf-vote')} />
          </View>
        ) : (
          <Button title="ابدأ الليل" variant="primary" size="lg" onPress={() => send('host:mf-night')} />
        )}
      </View>
    );
  }
  if (phase === 'discuss') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>تناقشوا: مين المافيا؟</Text>
          <TimerBadge endsAt={state.endsAt} />
          {hushedName ? <Banner kind="info" text={`${hushedName} مسكّت اليوم: لا كلام ولا تصويت`} /> : null}
        </Card>
        <Button title="يلا نصوّت" variant="primary" size="lg" onPress={() => send('host:mf-vote')} />
      </View>
    );
  }
  if (phase === 'vote') {
    const alive = (state.players ?? []).filter((p: any) => p.alive && !p.silenced);
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>صوّتوا من جوالاتكم</Text>
          {hushedName ? <Banner kind="info" text={`${hushedName} مسكّت اليوم وما يصوّت`} /> : null}
          <Pill text={`صوّت ${state.voted?.length ?? 0} من ${alive.length}`} />
        </Card>
        <Button title="اقفل التصويت" variant="primary" size="lg" onPress={() => send('host:mf-end-vote')} />
      </View>
    );
  }
  return (
    <View style={styles.wrap}>
      <Card style={styles.centerCard}>
        <Ionicons name="trophy" size={50} color={COLORS.accent} />
        <Text style={styles.h1}>{mafiaWinnerText(state.winner)}</Text>
      </Card>
      <Card>
        {(state.players ?? []).map((p: any) => (
          <View key={p.id} style={styles.rowBetween}>
            <Text style={styles.h2}>{p.name}</Text>
            <Pill text={MAFIA_ROLES[p.role]?.name ?? p.role} />
          </View>
        ))}
      </Card>
      <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
    </View>
  );
}

/* ---------- 6. «صح ولا خطأ» Host ---------- */
export function TruthHost({ state, act }: HostGameProps) {
  const { round, phase } = state;
  const send = (ev: string) => act(ev, { step: state.step });

  if (phase === 'statement') {
    return (
      <View style={styles.wrap}>
        <TimerBadge endsAt={round.endsAt} />
        <Card style={styles.centerCard}>
          <Text style={styles.question}>{round.statement}</Text>
          <Pill text={`جاوب ${round.answeredCount} من ${round.playerCount}`} />
        </Card>
        <Button title="اكشف الجواب" variant="primary" size="lg" onPress={() => send('host:tf-reveal')} />
      </View>
    );
  }
  if (phase === 'reveal') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>{round.statement}</Text>
          <Text style={styles.h1}>الإجابة: {round.result?.answer ? 'صح' : 'خطأ'}</Text>
        </Card>
        <StandingsList rows={state.standings} />
        <Button title={round.number >= round.total ? 'النتيجة النهائية' : 'العبارة الجاية'} variant="primary" size="lg" onPress={() => send('host:next')} />
      </View>
    );
  }
  return (
    <View style={styles.wrap}>
      <StandingsList rows={state.standings} showGain={false} />
      <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
    </View>
  );
}

/* ---------- 7. «مين فينا؟» Host ---------- */
export function WhoHost({ state, act }: HostGameProps) {
  const { round, phase } = state;
  const send = (ev: string) => act(ev, { step: state.step });

  if (phase === 'question') {
    return (
      <View style={styles.wrap}>
        <TimerBadge endsAt={round.endsAt} />
        <Card style={styles.centerCard}>
          <Text style={styles.question}>{round.question}</Text>
          <Pill text={`صوّت ${round.votedCount} من ${round.voterCount}`} />
        </Card>
        <Button title="اكشف الأصوات" variant="primary" size="lg" disabled={!round.votedCount} onPress={() => send('host:who-reveal')} />
      </View>
    );
  }
  if (phase === 'reveal') {
    const topNames = (round.result?.top ?? []).map((t: any) => t.name).join(' و ');
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>{round.question}</Text>
          <Text style={styles.h1}>{topNames || 'ما فيه أغلبية'}</Text>
        </Card>
        <StandingsList rows={state.standings} showGain={false} />
        <Button title={round.number >= round.total ? 'النتيجة النهائية' : 'السؤال الجاي'} variant="primary" size="lg" onPress={() => send('host:next')} />
      </View>
    );
  }
  return (
    <View style={styles.wrap}>
      <StandingsList rows={state.standings} showGain={false} />
      <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
    </View>
  );
}

/* ---------- 8. «الممثل» Host ---------- */
export function FakerHost({ state, act }: HostGameProps) {
  const { round, phase } = state;
  const send = (ev: string) => act(ev, { step: state.step });

  if (phase === 'prompt') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Pill text={round.categoryName} color="#facc15" />
          <Text style={styles.h1}>اقرؤوا مهمتكم في الجوال!</Text>
          <Text style={styles.muted}>{round.action}</Text>
        </Card>
        <Button title="عدّ تنازلي 3… 2… 1… نفّذ!" variant="primary" accent="#facc15" size="lg" onPress={() => send('host:fk-go')} />
        <Button title="اكشف السؤال على طول" variant="ghost" onPress={() => send('host:fk-reveal')} />
      </View>
    );
  }
  if (phase === 'countdown') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Pill text={round.categoryName} color="#facc15" />
          <Text style={styles.h1}>استعدوا… نفّذوا مع بعض!</Text>
          <TimerBadge endsAt={round.endsAt} />
          <Text style={styles.muted}>{round.action}</Text>
        </Card>
        <Button title="اكشف السؤال الحين" variant="ghost" onPress={() => send('host:fk-reveal')} />
      </View>
    );
  }
  if (phase === 'discuss') {
    return (
      <View style={styles.wrap}>
        <Card style={[styles.centerCard, { borderColor: '#facc15', borderWidth: 1.5 }]}>
          <Pill text={round.categoryName} color="#facc15" />
          <Text style={styles.muted}>المهمة كانت</Text>
          <Text style={styles.question}>{round.prompt}</Text>
        </Card>
        <Button title="يلا نصوّت: مين الممثل؟" variant="primary" accent="#facc15" size="lg" onPress={() => send('host:fk-vote')} />
      </View>
    );
  }
  if (phase === 'vote') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>{round.prompt}</Text>
          <Text style={styles.h1}>صوّتوا من جوالاتكم: مين الممثل؟</Text>
          <Pill text={`صوّت ${round.votedCount} من ${round.players.length}`} />
        </Card>
        <Button title="اقفل التصويت" variant="primary" size="lg" onPress={() => send('host:fk-close')} />
      </View>
    );
  }
  if (phase === 'taskResult') {
    const res = round.lastResult;
    return (
      <View style={styles.wrap}>
        <Banner
          kind="bad"
          text={
            res?.accused
              ? `${res.accused.name} أخذ الأغلبية… لكنه مو الممثل! الممثل لسا بينكم!`
              : 'ما اتفقتوا على أغلبية! الممثل نجا هالمرة!'
          }
        />
        <Button title="المهمة الجاية" variant="primary" accent="#facc15" size="lg" onPress={() => send('host:fk-next-task')} />
      </View>
    );
  }
  if (phase === 'roundOver') {
    return (
      <View style={styles.wrap}>
        <Banner
          kind={round.caught ? 'good' : 'bad'}
          text={
            round.aborted
              ? 'الممثل طلع من الغرفة'
              : round.caught
                ? `كشفتوه! الممثل هو ${round.faker?.name}`
                : `نجا الممثل! كان ${round.faker?.name}`
          }
        />
        <StandingsList rows={state.standings} />
        <Button
          title={state.roundNumber >= state.totalRounds ? 'النتيجة النهائية' : 'الجولة الجاية'}
          variant="primary"
          size="lg"
          onPress={() => send('host:next')}
        />
      </View>
    );
  }
  return (
    <View style={styles.wrap}>
      <StandingsList rows={state.standings} showGain={false} />
      <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
    </View>
  );
}

/* ---------- 9. «خمن المجهول» Host ---------- */
export function MysteryHost({ state, act }: HostGameProps) {
  const { round, phase } = state;
  const send = (ev: string) => act(ev, { step: state.step });
  const accent = '#2dd4bf';

  if (phase === 'answer') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Pill text={round.categoryName} color={accent} />
          <Text style={styles.h1}>كل واحد يجاوب من جواله!</Text>
          {round.endsAt ? <TimerBadge endsAt={round.endsAt} /> : null}
          <Pill text={`جاوب ${round.answeredCount} من ${round.players.length}`} />
        </Card>
        <Button title="اكشف الإجابات الحين" variant="primary" accent={accent} size="lg" onPress={() => send('host:my-close-answers')} />
      </View>
    );
  }
  if (phase === 'discuss') {
    return (
      <View style={styles.wrap}>
        <Card style={[styles.centerCard, { borderColor: accent, borderWidth: 1.5 }]}>
          <Pill text={round.categoryName} color={accent} />
          <Text style={styles.muted}>السؤال الحقيقي للجميع</Text>
          <Text style={styles.question}>{round.mainQuestion}</Text>
        </Card>
        {(round.answers ?? []).map((a: any) => (
          <Card key={a.id}>
            <Text style={styles.muted}>{a.name}</Text>
            <Text style={styles.h2}>{a.text || 'ما جاوب بالوقت'}</Text>
          </Card>
        ))}
        <Button title="افتح التصويت: مين المجهول؟" variant="primary" accent={accent} size="lg" onPress={() => send('host:my-vote')} />
      </View>
    );
  }
  if (phase === 'vote') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.muted}>{round.mainQuestion}</Text>
          <Text style={styles.h1}>صوّتوا من جوالاتكم: مين المجهول؟</Text>
          <Pill text={`صوّت ${round.votedCount} من ${round.players.length}`} />
        </Card>
        <Button title="اقفل التصويت واكشف المجهول" variant="primary" accent={accent} size="lg" onPress={() => send('host:my-close-vote')} />
      </View>
    );
  }
  if (phase === 'reveal') {
    const caught = round.result?.caught;
    return (
      <View style={styles.wrap}>
        <Banner
          kind={caught ? 'good' : 'bad'}
          text={
            round.aborted
              ? 'المجهول طلع من الغرفة'
              : caught
                ? `كشفتوه! المجهول هو ${round.mystery?.name}`
                : `نجا المجهول! كان ${round.mystery?.name}`
          }
        />
        {!round.aborted ? (
          <Card style={[styles.centerCard, { borderColor: '#f43f5e', borderWidth: 1.5 }]}>
            <Text style={styles.muted}>سؤال المجهول ({round.mystery?.name}) كان</Text>
            <Text style={styles.question}>{round.oddQuestion}</Text>
          </Card>
        ) : null}
        <StandingsList rows={state.standings} />
        <Button
          title={state.roundNumber >= state.totalRounds ? 'النتيجة النهائية' : 'الجولة الجاية'}
          variant="primary"
          accent={accent}
          size="lg"
          onPress={() => send('host:next')}
        />
      </View>
    );
  }
  return (
    <View style={styles.wrap}>
      <StandingsList rows={state.standings} showGain={false} />
      <Button title="لعبة جديدة" variant="primary" size="lg" onPress={() => act('host:restart', {})} />
    </View>
  );
}

/* ---------- 10. «المقياس» Host ---------- */
export function ScaleHost({ state, act }: HostGameProps) {
  const { round, phase } = state;
  const send = (ev: string) => act(ev, { step: state.step });
  const accent = '#facc15';

  if (phase === 'clue') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Pill text={round.categoryName} color={accent} />
          <Text style={styles.h1}>{round.psychic?.name} يكتب تلميحه…</Text>
          <Text style={styles.h2}>«{round.left}» ↔ «{round.right}»</Text>
        </Card>
        <Button title="غيّر المقياس" variant="ghost" onPress={() => send('host:wl-skip')} />
      </View>
    );
  }
  if (phase === 'guess') {
    return (
      <View style={styles.wrap}>
        <Card style={[styles.centerCard, { borderColor: accent, borderWidth: 1.5 }]}>
          <Text style={styles.muted}>تلميح {round.psychic?.name}</Text>
          <Text style={styles.question}>«{round.clue}»</Text>
          <Text style={styles.muted}>«{round.left}» ↔ «{round.right}»</Text>
          {round.endsAt ? <TimerBadge endsAt={round.endsAt} /> : null}
          <Pill text={`ثبّت ${round.guessedCount} من ${round.guesserCount}`} />
        </Card>
        <Button title="اكشف المقياس الحين" variant="primary" accent={accent} size="lg" onPress={() => send('host:wl-reveal')} />
        <Button title="غيّر المقياس" variant="ghost" onPress={() => send('host:wl-skip')} />
      </View>
    );
  }
  if (phase === 'reveal') {
    return (
      <View style={styles.wrap}>
        <Card style={styles.centerCard}>
          <Text style={styles.h1}>انكشف المقياس! (الهدف: {round.target}%)</Text>
          <Text style={styles.muted}>«{round.left}» ↔ «{round.right}»</Text>
        </Card>
        <StandingsList rows={state.standings} />
        <Button
          title={state.roundNumber >= state.totalRounds ? 'النتيجة النهائية' : 'الجولة الجاية'}
          variant="primary"
          accent={accent}
          size="lg"
          onPress={() => send('host:next')}
        />
      </View>
    );
  }
  return (
    <View style={styles.wrap}>
      <StandingsList rows={state.standings} showGain={false} />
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
  question: { fontFamily: FONTS.extraBold, fontSize: 20, color: COLORS.text, textAlign: 'center', lineHeight: 30 },
  muted: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.muted, textAlign: 'center' },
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
  slotOpen: { backgroundColor: 'rgba(47,224,160,0.16)', borderColor: '#2fe0a0' },
  slotTap: { borderColor: COLORS.accent },
  slotRank: { fontFamily: FONTS.extraBold, fontSize: 14, color: COLORS.accent, width: 32 },
  slotText: { flex: 1, fontFamily: FONTS.bold, fontSize: 15, color: COLORS.text, textAlign: 'right' },
  slotPts: { fontFamily: FONTS.extraBold, fontSize: 14, color: COLORS.good },
});
