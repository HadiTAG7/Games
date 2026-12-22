/* global h, icon, state, app, isRemote */
'use strict';

// How the big screen lays a room out, whatever the game. The games draw a
// plain <main>; this runs after each draw and, on a wide screen:
// - gathers a stage's buttons in one bar that stays at the bottom edge,
// - puts the standings beside the result instead of under it,
// - sizes the whole screen so it fills the TV and fits without scrolling.
// In the lobby the start button always stays in view, and while the host's
// remote is connected the settings fold away: they're on the remote.
const Tv = (() => {
  const WIDE = window.matchMedia('(min-width: 900px) and (min-aspect-ratio: 1/1)');
  const CONTROLS = '.actions, .tc-judge, .sc-judge, .btn, .kbd-hint';
  const INNER_CONTROLS = '.tc-landed > .actions, .tc-landed > .kbd-hint'; // shown with the wheel's result
  const LOBBY_KEEP = '.room-switch, #players, .tc-teams-head, .tc-teams, .start-bar, .game-pick-card';
  // Screens that tell a result: their parts come in one after the other, the standings last.
  const REVEALS = ['results', 'reveal', 'taskResult', 'roundOver'];
  const AT_ONCE = ['seen', 'letters', 'feud', 'top10', 'mafia']; // a board that's already up, or its own story

  const majlisBar = document.querySelector('.majlis-bar');
  // Kept by reference: a redraw replaces the top bar they sit in.
  const majlisMenu = document.querySelector('.majlis-menu');
  const soundDock = document.querySelector('.sound-dock');
  let settingsOpen = false;
  let fitted = { key: null, zoom: 1, since: 0 };
  const SETTLE_MS = 900; // while a new screen comes in its size isn't final yet

  const wide = () => WIDE.matches && !isRemote() && document.body.classList.contains('majlis-tv');

  /* ---------- Lobby ---------- */

  const settingsButton = h('button', {
    type: 'button',
    class: 'btn small ghost lobby-settings',
    onclick: () => {
      settingsOpen = !settingsOpen;
      dress();
    },
  });

  function lobby(main, tv) {
    const start = main.querySelector('#start');
    if (!start) return;
    let bar = start.closest('.start-bar');
    if (!bar) {
      const parts = [];
      for (let el = start; el; el = el.nextElementSibling) parts.push(el);
      bar = h('div', { class: 'start-bar' });
      start.before(bar);
      bar.append(...parts);
    }
    const remote = tv && Boolean(state.remoteConnected);
    if (!remote) settingsOpen = false; // no remote: everything is here, always
    document.body.classList.toggle('tv-compact', remote && !settingsOpen);
    if (!remote) {
      settingsButton.remove();
      return;
    }
    for (const el of bar.parentElement.children) {
      el.classList.toggle('lobby-keep', el.matches(LOBBY_KEEP) || el.nextElementSibling?.id === 'players');
    }
    const label = settingsOpen ? ' أخفِ الإعدادات' : ' إعدادات اللعبة';
    // Only when it changes: a new icon loads, and a load lays the screen out again.
    if (settingsButton.textContent !== label) settingsButton.replaceChildren(icon('settings'), label);
    if (settingsButton.parentElement !== bar) bar.append(settingsButton);
  }

  /* ---------- A stage ---------- */

  const isStandings = (el) => Boolean(el?.matches('.standings'));
  const isSide = (el) => el.matches('.standings, #night-card, .game-pick-card, [data-side]')
    || (/^H[23]$/.test(el.tagName) && (isStandings(el.nextElementSibling) || Boolean(el.nextElementSibling?.matches('[data-side]'))));

  function stage(main) {
    let body = main.querySelector(':scope > .stage-body');
    let side = main.querySelector(':scope > .stage-side');
    let bar = main.querySelector(':scope > .stage-bar');
    const loose = [...main.children].filter((el) => el !== body && el !== side && el !== bar && !el.matches('.confetti'));
    const controls = [...loose.filter((el) => el.matches(CONTROLS)), ...main.querySelectorAll(INNER_CONTROLS)];
    // The final's own standings belong under the podium; its side is for the night and the next game.
    const aside = loose.filter((el) => !controls.includes(el) && isSide(el) && !(main.matches('.final') && (isStandings(el) || isStandings(el.nextElementSibling))));
    const rest = loose.filter((el) => !controls.includes(el) && !aside.includes(el));
    if (aside.length && !side) {
      side = h('aside', { class: 'stage-side' });
      body = h('div', { class: main.className.replace(/\bnarrow\b/, '').concat(' stage-body') });
      main.append(body, side);
    }
    if (side) {
      body.append(...rest);
      side.append(...aside);
    }
    if (controls.length) {
      bar ??= h('div', { class: 'stage-bar' });
      bar.append(...controls);
    }
    if (bar) main.append(bar);
    main.classList.toggle('split', Boolean(side?.childElementCount));

    if (REVEALS.includes(state.phase) && !AT_ONCE.includes(state.gameType) && !app.classList.contains('calm') && !main.dataset.staged) {
      main.dataset.staged = '';
      const parts = [...(body ?? main).children].filter((el) => el !== bar && el !== side && !el.matches('.confetti'));
      parts.concat(side ?? []).forEach((el, i) => {
        el.classList.add('stage-in');
        el.style.setProperty('--i', i);
      });
    }
  }

  /* ---------- Size ---------- */

  /** The largest size at which the whole page still fits the screen; never too small to read from the sofa. */
  function fit(main, key) {
    const base = window.innerWidth / 1250;
    const top = document.documentElement;
    const scroll = window.scrollY;
    const fits = (zoom) => {
      main.style.zoom = zoom;
      return top.scrollHeight <= window.innerHeight && top.scrollWidth <= window.innerWidth;
    };
    let low = base * 0.74;
    // While a screen stays up it only ever shrinks, so it doesn't jump about with every vote.
    const same = fitted.key === key;
    const since = same ? fitted.since : Date.now();
    if (!same) setTimeout(later, SETTLE_MS - 200);
    let high = same && Date.now() - since > SETTLE_MS ? Math.max(low, fitted.zoom) : base * 1.5;
    if (!fits(high)) {
      for (let i = 0; i < 6; i++) {
        const mid = (low + high) / 2;
        if (fits(mid)) low = mid;
        else high = mid;
      }
      main.style.zoom = low;
      high = low;
    }
    fitted = { key, zoom: high, since };
    if (window.scrollY !== scroll) window.scrollTo(0, scroll);
  }

  /** «وضع المجلس» and the sound buttons sit in the top bar on the TV, so they don't take a row of their own. */
  function placeMenu(tv) {
    const home = (tv && app.querySelector('.topbar')) || majlisBar;
    for (const el of [majlisMenu, soundDock]) {
      if (el && home && el.parentElement !== home) home.append(el);
    }
  }

  function dress() {
    if (typeof state === 'undefined' || !state) return;
    const tv = wide();
    document.body.classList.toggle('tv', tv);
    app.style.setProperty('--tv-base', (window.innerWidth / 1400).toFixed(3));
    placeMenu(tv);
    const main = app.querySelector('main');
    if (!main) return;
    const inLobby = state.phase === 'lobby';
    if (inLobby && !isRemote()) lobby(main, tv);
    else document.body.classList.remove('tv-compact');
    if (!tv || state.gamePick) {
      main.style.zoom = '';
      return;
    }
    if (!inLobby) stage(main);
    if (inLobby && !document.body.classList.contains('tv-compact')) main.style.zoom = '';
    else fit(main, `${state.gameType}:${state.phase}:${state.roundNumber ?? ''}:${state.players?.length ?? ''}`);
  }

  // Pictures arrive and boxes open after the draw.
  let queued = false;
  const later = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      dress();
    });
  };
  window.addEventListener('resize', later);
  document.addEventListener('tv:fit', later);
  document.fonts?.ready.then(later);
  majlisMenu?.addEventListener('change', later); // the big layout switched on or off
  app.addEventListener('load', later, true);
  app.addEventListener('toggle', later, true);

  return { dress };
})();
