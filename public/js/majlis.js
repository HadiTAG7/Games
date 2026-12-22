/* global h, storage, sfx */
'use strict';

const Majlis = (() => {
  function mount({ isTV = () => false } = {}) {
    const key = 'alshilla:majlis';
    const prefs = storage(key) || {};
    const synth = window.speechSynthesis;
    const supportsSpeech = Boolean(synth && window.SpeechSynthesisUtterance);
    const status = h('small', { role: 'status' });
    const controls = h('div', { class: 'majlis-controls' });
    const summary = h('summary', {}, 'وضع المجلس');
    const panel = h('details', { class: 'majlis-menu' }, summary, controls);
    const bar = h('div', { class: 'majlis-bar' }, panel);
    document.body.insertBefore(bar, document.getElementById('app'));
    let current = null;
    let currentKey = null;
    let lastTV = null;
    let spoken = null;
    let utterance = null;
    let lock = null;
    let requestingLock = false;
    let pageActive = true;

    function option(pref, label, apply) {
      const input = h('input', { type: 'checkbox' });
      input.checked = prefs[pref] === true;
      input.onchange = () => {
        prefs[pref] = input.checked;
        storage(key, prefs);
        apply();
      };
      const row = h('label', {}, input, label);
      controls.append(row);
      return { row, input };
    }

    // The big layout is what a TV shows unless it's turned off here («tv», so an old choice of the black look doesn't count).
    if (prefs.tv === undefined) prefs.tv = true;
    const screen = option('tv', 'عرض كبير يملأ الشاشة', sync);
    const large = option('large', 'تكبير نص الجوال', sync);
    const contrast = option('contrast', 'تباين عالٍ على هذا الجهاز', sync);
    const speech = option('speech', 'قراءة السؤال العلني تلقائيًا', () => {
      if (!speech.input.checked) stop();
      sync();
    });
    speech.input.disabled = !supportsSpeech;
    const replay = h('button', { type: 'button', class: 'btn small', onclick: () => read(true) }, 'اقرأ السؤال الآن');
    controls.append(replay, status);
    const awake = option('awake', 'إبقاء الشاشة مضاءة', syncWake);
    awake.row.hidden = !navigator.wakeLock?.request;
    panel.onkeydown = (event) => {
      event.stopPropagation(); // Room shortcuts also listen for Space and Enter.
      if (event.key === 'Escape') {
        panel.open = false;
        summary.focus();
      }
    };
    document.addEventListener('pointerdown', (event) => {
      if (panel.open && !panel.contains(event.target)) panel.open = false;
    });

    function stop() {
      if (!utterance) return;
      utterance = null;
      synth.cancel();
      sfx.duck(false);
    }

    function canRead() {
      return pageActive && isTV() && supportsSpeech && !document.hidden && sfx.enabled() && Boolean(current);
    }

    function read(manual = false) {
      if (!canRead() || (!manual && (!speech.input.checked || spoken === currentKey))) return;
      stop();
      const voices = synth.getVoices();
      const voice = voices.find((v) => /^ar(?:[-_]|$)/i.test(v.lang));
      if (voices.length && !voice) {
        status.textContent = 'أضف صوتًا عربيًا من إعدادات جهازك للقراءة.';
        return;
      }
      const next = new SpeechSynthesisUtterance(current.text);
      next.lang = voice?.lang || 'ar-SA';
      if (voice) next.voice = voice;
      spoken = currentKey;
      utterance = next;
      function finish(error) {
        if (utterance !== next) return;
        utterance = null;
        sfx.duck(false);
        if (error) status.textContent = 'تعذّرت القراءة. اضغط «اقرأ السؤال الآن» للمحاولة.';
      }
      next.onstart = () => { if (utterance === next) sfx.duck(true); };
      next.onend = () => finish(false);
      next.onerror = () => finish(true);
      try { synth.speak(next); } catch { finish(true); }
    }

    async function syncWake() {
      const wanted = () => pageActive && awake.input.checked && !document.hidden;
      if (!wanted()) {
        if (lock) {
          const old = lock;
          lock = null;
          await old.release().catch(() => {});
        }
        return;
      }
      if (!navigator.wakeLock || lock || requestingLock) return;
      requestingLock = true;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (!wanted()) {
          await next.release();
          requestingLock = false;
          if (wanted()) await syncWake();
        }
        else {
          lock = next;
          next.addEventListener('release', () => { if (lock === next) lock = null; });
        }
      } catch {
        if (wanted()) status.textContent = 'تعذّر إبقاء الشاشة مضاءة في هذا المتصفح.';
      } finally {
        requestingLock = false;
      }
    }

    function sync() {
      const tv = isTV();
      const big = tv && screen.input.checked;
      document.body.classList.toggle('majlis-tv', big);
      document.body.classList.toggle('majlis-large', !tv && large.input.checked);
      document.body.classList.toggle('majlis-contrast', contrast.input.checked);
      screen.row.hidden = !tv;
      large.row.hidden = tv;
      speech.row.hidden = replay.hidden = !tv;
      replay.disabled = !canRead();
      status.textContent = tv && !supportsSpeech ? 'القراءة الصوتية غير متاحة في هذا المتصفح.'
        : tv && !sfx.enabled() ? 'شغّل صوت الشاشة لقراءة السؤال.' : '';
      if (!canRead()) stop();
      read();
    }

    function update(state) {
      const tv = isTV();
      const prompt = tv && !state?.gamePick && !state?.night?.crowned ? state?.publicPrompt : null;
      const nextKey = prompt ? JSON.stringify([state.code, prompt.id, prompt.text]) : null;
      if (lastTV === tv && nextKey === currentKey) return;
      lastTV = tv;
      if (nextKey !== currentKey) {
        stop();
        spoken = null;
      }
      current = prompt;
      currentKey = nextKey;
      sync();
    }

    document.addEventListener('majlis:sound', sync);
    synth?.addEventListener?.('voiceschanged', () => read());
    document.addEventListener('visibilitychange', () => {
      sync();
      syncWake();
    });
    window.addEventListener('pagehide', () => {
      pageActive = false;
      stop();
      syncWake();
    });
    window.addEventListener('pageshow', () => {
      pageActive = true;
      syncWake();
    });
    sync();
    syncWake();
    return { update };
  }
  return { mount };
})();
