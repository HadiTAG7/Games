'use strict';

// What each screen sees of «مافيا». Roles go only to their owner; the mafia
// see each other (and, at night, who each points at); the mayor is known to
// all; the dead see everyone. The big screen sees a role only once its
// player is out (if the host chose that) or when the game is over. Deaths
// only happen once the story of the night (or vote) is told, so nothing
// here can give them away early.

const { MIN_PLAYERS, DISCUSS_OPTIONS, NIGHT_OPTIONS } = require('./mafia');

function playersView(room, { all }) {
  const { game } = room;
  return room.playerList().map((p) => {
    const g = game.players.get(p.id);
    const inGame = Boolean(g?.role);
    const shown = inGame && (all || g.role === 'mayor' || (!g.alive && game.settings.revealOnDeath));
    return {
      id: p.id, name: p.name, connected: p.connected, inGame, alive: inGame && g.alive, role: shown ? g.role : null, silenced: inGame && game.silenced === p.id,
    };
  });
}

function announcementView(room, { all }) {
  const { game } = room;
  const a = game.announcement;
  if (!a) return null;
  const who = (id) => {
    if (!id || id === 'none') return id;
    const shown = all || game.settings.revealOnDeath || game.roleOf(id) === 'mayor';
    return { id, name: room.nameOf(id), role: shown ? game.roleOf(id) : null };
  };
  if (a.kind === 'morning') {
    const silenced = a.silenced ? { id: a.silenced, name: room.nameOf(a.silenced) } : null;
    return { kind: a.kind, deaths: a.deaths.map(who), saved: a.saved, shot: a.shot, silenced };
  }
  return {
    kind: a.kind,
    out: who(a.out),
    tally: a.tally.map((t) => ({ target: t.target === 'none' ? 'none' : { id: t.target, name: room.nameOf(t.target) }, votes: t.votes })),
    votes: a.votes.map((v) => ({ voter: room.nameOf(v.voter), target: v.target === 'none' ? 'none' : room.nameOf(v.target) })),
  };
}

/** The night's or the vote's story, line by line; a death's role shows under the same rule as the announcement's. */
function storyView(room, { all }) {
  const { game } = room;
  const { story } = game;
  if (!story) return null;
  const roleShown = (id) => all || game.settings.revealOnDeath || game.roleOf(id) === 'mayor';
  return {
    kind: story.kind,
    startedAt: story.startedAt,
    endsAt: story.endsAt,
    told: story.told,
    beats: story.beats.map(({ who, death, ...beat }) => ({
      ...beat,
      name: who ? room.nameOf(who) ?? '…' : null,
      role: death && who && roleShown(who) ? game.roleOf(who) : null,
    })),
  };
}

function baseView(room, { all }) {
  const { game } = room;
  const alive = game.alive();
  return {
    phase: game.phase,
    step: game.step,
    settings: game.settings,
    lineup: game.lineup(),
    dayNumber: game.dayNumber,
    endsAt: game.endsAt,
    winner: game.winner,
    players: playersView(room, { all }),
    mayor: game.phase === 'lobby' ? null : game.mayor(),
    nightProgress: game.night ? { acted: alive.filter((id) => game.night.picks.has(id)).length, total: alive.length } : null,
    voted: game.vote ? alive.filter((id) => game.vote.votes.has(id)) : null,
    announcement: announcementView(room, { all }),
    story: storyView(room, { all }),
    rules: { minPlayers: MIN_PLAYERS, discussOptions: DISCUSS_OPTIONS, nightOptions: NIGHT_OPTIONS },
  };
}

function hostView(room) {
  return baseView(room, { all: room.game.phase === 'final' });
}

function playerView(room, playerId) {
  const { game } = room;
  const me = game.players.get(playerId);
  const role = me?.role ?? null;
  const dead = Boolean(role) && !me.alive;
  const view = baseView(room, { all: game.phase === 'final' || dead });
  const mafia = game.isMafia(playerId);
  const plan = mafia && game.night && game.isKiller(playerId) ? game.mafiaPlan() : null;
  const silencer = game.night ? game.silencer() : null;
  const person = (id) => (id ? { id, name: room.nameOf(id) } : null);
  return {
    ...view,
    me: {
      id: playerId,
      name: room.nameOf(playerId),
      role,
      inGame: Boolean(role),
      alive: Boolean(role) && me.alive,
      // The mafia see each other, and tonight who each points at and whether they've confirmed.
      // The silencer's pick is who they silence, not a vote for the victim.
      team: mafia
        ? [...game.players].filter(([id]) => game.isMafia(id) && id !== playerId).map(([id, p]) => ({
          id,
          name: room.nameOf(id),
          role: p.role,
          alive: p.alive,
          silencing: id === silencer,
          killing: Boolean(game.night) && game.isKiller(id),
          pick: person(game.night?.picks.get(id) ?? null),
          confirmed: Boolean(plan?.confirmed.includes(id)),
        }))
        : null,
      silencing: playerId === silencer,
      killing: Boolean(game.night) && game.isKiller(playerId),
      hush: mafia && game.night ? person(game.night.hush) : null,
      silenced: game.silenced === playerId,
      lastSilenced: playerId === silencer ? game.lastSilenced : null,
      plan: plan ? { team: plan.team, agreed: person(plan.agreed), confirmed: plan.confirmed.includes(playerId), locked: plan.locked } : null,
      picked: game.night ? game.night.picks.has(playerId) : false,
      pick: game.night ? game.night.picks.get(playerId) ?? null : null,
      vote: game.vote ? game.vote.votes.get(playerId) ?? null : null,
      checks: role === 'police' ? game.checks.map((c) => ({ night: c.night, name: room.nameOf(c.target) ?? 'لاعب غادر', mafia: c.mafia })) : null,
      bulletUsed: role === 'sniper' ? game.bulletUsed : null,
      lastSaved: role === 'doctor' ? game.lastSaved : null,
    },
  };
}

module.exports = { hostView, playerView };
