/* global h, icon */
'use strict';

// Blind audio player for «سين جيم» (host screen + /account preview):
// plays a verified YouTube clip or direct audio file from `start` for `duration`
// seconds WITHOUT showing any video, thumbnail, channel, or title (anti-spoiler).
const BlindAudio = (() => {
  let ytApiPromise = null;
  let active = null; // currently mounted main controller (for stopAll + remote control)
  let seq = 0;

  function loadYouTubeApi() {
    if (window.YT?.Player) return Promise.resolve(window.YT);
    if (ytApiPromise) return ytApiPromise;
    ytApiPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prev === 'function') prev();
        resolve(window.YT);
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('YouTube API failed to load'));
      };
      document.head.appendChild(script);
    });
    return ytApiPromise;
  }

  function fmt(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}`;
  }

  function stopAll() {
    if (active) {
      active.destroy();
      active = null;
    }
  }

  function handleCommand(action) {
    if (!active) return;
    if (action === 'play') active.play();
    else if (action === 'pause') active.pause();
    else if (action === 'replay') active.replay();
  }

  function toggle() {
    if (!active) return;
    if (active.isPlaying()) active.pause();
    else active.play();
  }

  /**
   * Builds a sleek blind-audio card.
   * spec: { type: 'youtube', id, start, duration }
   *     | { type: 'file', src, start, duration }
   *     | { kind: 'blind', duration } (player phones: no URL/ID ever sent!)
   */
  function card(spec, { compact = false, registerActive = true } = {}) {
    if (!spec) return null;
    const duration = Math.max(5, Math.min(60, Number(spec.duration) || 18));
    const start = Math.max(0, Number(spec.start) || 0);

    // Player phone: spoiler-free notice only (sound comes from the room screen).
    if (spec.kind === 'blind') {
      return h('div', { class: 'sj-audio-blind-note' },
        icon('music'),
        h('span', {}, `مقطع صوتي (${duration} ثانية) — استمع من الشاشة الرئيسية`),
      );
    }

    const myId = ++seq;
    let playing = false;
    let destroyed = false;
    let timer = null;
    let ytPlayer = null;
    let ytHost = null;
    let ytReady = false;
    let pendingPlay = false;
    let htmlAudio = null;

    const eqBars = Array.from({ length: 12 }, (_, i) => h('span', {
      class: 'sj-eq-bar',
      style: `--i:${i}`,
    }));
    const playIconWrap = h('span', { class: 'sj-audio-ico' }, icon('play'));
    const playLabel = h('span', {}, compact ? 'اسمع' : 'تشغيل المقطع');
    const playBtn = h('button', { type: 'button', class: `btn primary${compact ? ' small' : ''}` }, playIconWrap, ' ', playLabel);
    const replayBtn = h('button', { type: 'button', class: `btn ghost${compact ? ' small' : ''}`, title: 'إعادة من البداية' }, icon('rotate-ccw'), compact ? null : ' إعادة');
    const fill = h('div', { class: 'sj-audio-fill' });
    const timeText = h('span', { class: 'sj-audio-time', dir: 'ltr' }, `0:00 / ${fmt(duration)}`);
    const statusText = h('span', { class: 'sj-audio-status' }, compact ? `${fmt(start)} · ${duration}ث` : 'صوت فقط — العنوان مخفي لمنع الحرق');
    const root = h('div', { class: `sj-audio${compact ? ' compact' : ''}`, 'data-audio-id': String(myId) },
      h('div', { class: 'sj-audio-top' },
        h('div', { class: 'sj-audio-badge' }, icon('music'), ' مقطع صوتي'),
        timeText,
      ),
      h('div', { class: 'sj-eq', 'aria-hidden': 'true' }, eqBars),
      h('div', { class: 'sj-audio-bar' }, fill),
      h('div', { class: 'sj-audio-controls' }, playBtn, replayBtn),
      statusText,
    );

    function setPlayingState(next) {
      playing = next;
      root.classList.toggle('playing', playing);
      playIconWrap.replaceChildren(icon(playing ? 'pause' : 'play'));
      playLabel.textContent = playing ? (compact ? 'إيقاف' : 'إيقاف مؤقت') : (compact ? 'اسمع' : 'تشغيل المقطع');
    }

    function setProgress(elapsed) {
      const clamped = Math.max(0, Math.min(duration, elapsed));
      fill.style.width = `${(clamped / duration) * 100}%`;
      timeText.textContent = `${fmt(clamped)} / ${fmt(duration)}`;
    }

    function stopTimer() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    }

    function stopNative() {
      stopTimer();
      if (htmlAudio) {
        try { htmlAudio.pause(); } catch { /* ignore */ }
      }
      if (ytPlayer && ytReady) {
        try { ytPlayer.pauseVideo(); } catch { /* ignore */ }
      }
      setPlayingState(false);
    }

    function startPolling(getTime, onEnd) {
      stopTimer();
      timer = setInterval(() => {
        if (destroyed || !playing) return;
        const now = getTime();
        if (!Number.isFinite(now)) return;
        const elapsed = Math.max(0, now - start);
        setProgress(elapsed);
        if (elapsed >= duration) {
          stopNative();
          setProgress(0);
          if (onEnd) onEnd();
        }
      }, 140);
    }

    function ensureYouTube() {
      if (ytPlayer) return;
      statusText.textContent = 'جاري تجهيز المقطع الصوتي…';
      ytHost = document.createElement('div');
      ytHost.className = 'sj-yt-hidden';
      const inner = document.createElement('div');
      ytHost.appendChild(inner);
      document.body.appendChild(ytHost);
      loadYouTubeApi().then((YT) => {
        if (destroyed) return;
        ytPlayer = new YT.Player(inner, {
          height: '200',
          width: '200',
          videoId: spec.id,
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            start,
          },
          events: {
            onReady: () => {
              if (destroyed) return;
              ytReady = true;
              statusText.textContent = compact ? `${fmt(start)} · ${duration}ث` : 'صوت فقط — العنوان مخفي لمنع الحرق';
              if (pendingPlay) {
                pendingPlay = false;
                play();
              }
            },
            onStateChange: (ev) => {
              if (destroyed) return;
              if (ev.data === YT.PlayerState.PLAYING) {
                setPlayingState(true);
                startPolling(() => ytPlayer.getCurrentTime(), () => {
                  try { ytPlayer.seekTo(start, true); } catch { /* ignore */ }
                });
              } else if (ev.data === YT.PlayerState.PAUSED || ev.data === YT.PlayerState.ENDED) {
                stopTimer();
                setPlayingState(false);
              }
            },
            onError: () => {
              if (destroyed) return;
              stopTimer();
              setPlayingState(false);
              statusText.textContent = 'تعذّر تشغيل مقطع اليوتيوب — تأكد إن المقطع يسمح بالتشغيل أو بدّل الرابط';
            },
          },
        });
      }).catch(() => {
        if (!destroyed) statusText.textContent = 'تعذّر تحميل مشغّل الصوت — تأكد من الاتصال بالإنترنت';
      });
    }

    function ensureHtmlAudio() {
      if (htmlAudio) return htmlAudio;
      htmlAudio = new Audio(spec.src);
      htmlAudio.preload = 'metadata';
      htmlAudio.addEventListener('ended', () => {
        stopTimer();
        setPlayingState(false);
        setProgress(0);
      });
      htmlAudio.addEventListener('error', () => {
        stopTimer();
        setPlayingState(false);
        statusText.textContent = 'تعذّر تشغيل الملف الصوتي';
      });
      return htmlAudio;
    }

    function play(fromStart = false) {
      if (destroyed) return;
      if (active && active !== controller) active.pause();
      if (registerActive) active = controller;

      if (spec.type === 'youtube') {
        if (!ytPlayer) {
          pendingPlay = true;
          ensureYouTube();
          return;
        }
        if (!ytReady) {
          pendingPlay = true;
          return;
        }
        try {
          const cur = ytPlayer.getCurrentTime();
          if (fromStart || !Number.isFinite(cur) || cur < start || cur >= start + duration - 0.3) {
            ytPlayer.seekTo(start, true);
            setProgress(0);
          }
          ytPlayer.playVideo();
        } catch {
          statusText.textContent = 'تعذّر تشغيل المقطع — اضغط مرة ثانية';
        }
        return;
      }

      const audio = ensureHtmlAudio();
      const begin = () => {
        if (destroyed) return;
        if (fromStart || audio.currentTime < start || audio.currentTime >= start + duration - 0.3) {
          try { audio.currentTime = start; } catch { /* ignore */ }
          setProgress(0);
        }
        const p = audio.play();
        if (p?.catch) p.catch(() => { statusText.textContent = 'اضغط تشغيل للسماح بالصوت'; });
        setPlayingState(true);
        startPolling(() => audio.currentTime, () => {
          try { audio.currentTime = start; } catch { /* ignore */ }
        });
      };
      if (audio.readyState >= 1) begin();
      else audio.addEventListener('loadedmetadata', begin, { once: true });
    }

    function pause() {
      pendingPlay = false;
      stopNative();
    }

    function replay() {
      play(true);
    }

    function destroy() {
      destroyed = true;
      pendingPlay = false;
      stopTimer();
      if (htmlAudio) {
        try { htmlAudio.pause(); htmlAudio.src = ''; } catch { /* ignore */ }
        htmlAudio = null;
      }
      if (ytPlayer) {
        try { ytPlayer.destroy(); } catch { /* ignore */ }
        ytPlayer = null;
      }
      if (ytHost) {
        ytHost.remove();
        ytHost = null;
      }
      if (active === controller) active = null;
    }

    const controller = {
      play: () => play(false),
      pause,
      replay,
      destroy,
      isPlaying: () => playing,
    };

    playBtn.onclick = () => (playing ? pause() : play(false));
    replayBtn.onclick = () => replay();

    if (registerActive) {
      stopAll();
      active = controller;
      // Pre-warm YouTube player on the big host screen so tapping Play starts fast.
      if (spec.type === 'youtube' && !compact) ensureYouTube();
    }

    return root;
  }

  return { card, stopAll, handleCommand, toggle };
})();
