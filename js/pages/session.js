import { db } from '../db.js';
import { DEFAULT_SETTINGS } from '../state.js';
import { startCamera } from '../camera.js';
import { startDetection } from '../detection.js';
import { acquireWakeLock } from '../wakeLock.js';
import { beep, vibrate } from '../audio.js';
import { bestLap, formatLapTime, shouldDebounce } from '../timing.js';
import { el, mount } from '../dom.js';

export async function renderSession({ mount: root, params, query }) {
  const sessionId = Number(params.id);
  const maxLaps = Math.max(1, Number(query.maxLaps ?? 50));
  const session = await db.get('sessions', sessionId);

  if (!session) {
    mount(root, screen('Session not found', el('p', { class: 'empty' }, 'This session no longer exists.')));
    return;
  }
  if (session.endedAt) {
    return renderSummary(root, session);
  }

  const stored = (await db.getSettings()) ?? {};
  const settings = { ...DEFAULT_SETTINGS, ...stored };
  let laps = await db.lapsBySession(sessionId);

  // DOM ----------------------------------------------------------------------
  const video = el('video', { autoplay: true, playsinline: true, muted: true });
  const titleEl = el('h1', { class: 'truncate', style: { padding: '0 8px' } }, session.name);
  const fpsBadge = el('div', { class: 'badge' }, '0fps');
  const errorBox = el('div', {
    style: {
      position: 'absolute', inset: 0, display: 'none', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(0,0,0,0.8)', color: 'var(--danger)', textAlign: 'center', padding: '24px'
    }
  });

  const timerLabel = el('div', { class: 'label' }, 'Awaiting first crossing');
  const timerValue = el('div', { class: 'time' }, '0:00.000');
  const timerCard = el('div', { class: 'timer-card' }, [timerLabel, timerValue]);

  const lastValue = el('div', { class: 'time' }, '–');
  const bestValue = el('div', { class: 'time' }, '–');
  const statsStrip = el('div', { class: 'stats-strip' }, [
    el('div', { class: 'stat-mini' }, [el('div', { class: 'label' }, 'Last'), lastValue]),
    el('div', { class: 'stat-mini' }, [el('div', { class: 'label' }, 'Best'), bestValue])
  ]);

  const recentLapsList = el('ul', { class: 'recent-laps list' });
  const sheetInner = el('div', { class: 'inner' });

  const view = el('div', { class: 'fullscreen' }, [
    video,
    errorBox,
    el('div', { class: 'top-bar' }, [
      el('div', { class: 'row' }, [
        el('a', { class: 'btn icon', href: '#/' }, '←'),
        titleEl,
        fpsBadge
      ])
    ]),
    timerCard,
    statsStrip,
    el('div', { class: 'bottom-sheet' }, sheetInner)
  ]);
  mount(root, view);

  // Start camera + wake lock + detector --------------------------------------
  let camera = null;
  let wake = null;
  let detection = null;
  try {
    camera = await startCamera({ facing: 'environment' });
    video.srcObject = camera.stream;
    fpsBadge.textContent = `${camera.fps || 0}fps`;
  } catch (err) {
    errorBox.style.display = 'flex';
    errorBox.textContent = err.message ?? 'Camera failed';
  }
  if (camera) {
    wake = acquireWakeLock();
    const config = buildDetectorConfig(session);
    if (config) {
      detection = startDetection({
        video,
        config,
        onCrossing: handleCrossing,
        onDebug: (s) => (fpsBadge.textContent = `${Math.round(s.fps)}fps`)
      });
    }
  }

  // Live timer state ---------------------------------------------------------
  let lastCrossingPerf = null;
  let sessionStartedPerf = null;
  let now = performance.now();
  const tick = setInterval(() => {
    now = performance.now();
    redrawTimer();
  }, 50);

  function redrawTimer() {
    if (sessionStartedPerf == null) {
      timerValue.textContent = '0:00.000';
      timerLabel.textContent = 'Awaiting first crossing';
      return;
    }
    const since = now - (lastCrossingPerf ?? sessionStartedPerf);
    timerValue.textContent = formatLapTime(since);
    timerLabel.textContent = `Lap ${laps.length + 1} of ${maxLaps}`;
  }

  function refreshStats() {
    const last = laps[laps.length - 1];
    const best = bestLap(laps);
    lastValue.textContent = last ? formatLapTime(last.durationMs) : '–';
    bestValue.textContent = best ? formatLapTime(best.durationMs) : '–';
    bestValue.classList.toggle(
      'success',
      !!best && !!last && last.durationMs === best.durationMs
    );

    // Recent laps list
    const bestId = best ? laps.find((l) => l.durationMs === best.durationMs)?.id : null;
    const recent = laps.slice().reverse().slice(0, 3);
    recentLapsList.replaceChildren(
      ...recent.map((l) =>
        el('li', {}, [
          el('span', { class: 'text-muted' }, `Lap ${l.lapNumber}`),
          el('span', { class: `time ${l.id === bestId ? 'success' : ''}` }, formatLapTime(l.durationMs))
        ])
      )
    );
    if (laps.length === 0) {
      recentLapsList.replaceChildren(
        el(
          'li',
          { style: { textAlign: 'center', color: 'var(--muted)' } },
          el('span', { style: { width: '100%' } }, 'Drive across the line to start the clock.')
        )
      );
    }
    renderSheet();
  }

  function renderSheet() {
    const discardBtn = el(
      'button',
      {
        class: 'btn surface',
        onClick: () => endSession(false)
      },
      'Discard'
    );
    const saveBtn = el(
      'button',
      {
        class: 'btn primary flex1',
        disabled: laps.length === 0,
        onClick: () => endSession(true)
      },
      laps.length === 0 ? 'No laps yet' : 'End & save'
    );
    const note = laps.length >= maxLaps
      ? el('p', { class: 'text-center text-muted', style: { fontSize: '12px' } }, 'Reached max laps. Save the session.')
      : null;
    sheetInner.replaceChildren(
      recentLapsList,
      el('div', { style: { display: 'flex', gap: '8px' } }, [discardBtn, saveBtn]),
      note
    );
  }

  async function handleCrossing(e) {
    if (laps.length >= maxLaps) return;
    if (shouldDebounce(e.ts, lastCrossingPerf, session.minLapTimeMs)) return;
    const last = lastCrossingPerf;
    lastCrossingPerf = e.ts;
    if (sessionStartedPerf == null) {
      sessionStartedPerf = e.ts;
      beep({ frequency: 660, durationMs: 80, volume: settings.beepVolume });
      redrawTimer();
      refreshStats();
      return;
    }
    const startTs = last ?? sessionStartedPerf;
    const durationMs = Math.round(e.ts - startTs);
    const lapNumber = laps.length + 1;
    const lapId = await db.add('laps', {
      sessionId: session.id,
      lapNumber,
      durationMs,
      timestamp: Date.now(),
      confidence: e.confidence
    });
    laps = [...laps, { id: lapId, sessionId: session.id, lapNumber, durationMs, timestamp: Date.now(), confidence: e.confidence }];
    beep({ frequency: 880, durationMs: 120, volume: settings.beepVolume });
    vibrate(200);
    refreshStats();
    redrawTimer();
  }

  async function endSession(save) {
    if (save) {
      await db.update('sessions', session.id, { endedAt: Date.now() });
      cleanup();
      location.hash = `/history/${session.id}`;
    } else {
      await db.deleteSession(session.id);
      cleanup();
      location.hash = '/history';
    }
  }

  function cleanup() {
    clearInterval(tick);
    detection?.stop();
    wake?.release();
    if (camera) camera.stop();
  }

  refreshStats();
  redrawTimer();

  return cleanup;
}

function renderSummary(root, session) {
  // Loaded laps for summary too
  return (async () => {
    const laps = await db.lapsBySession(session.id);
    const best = bestLap(laps);
    const total = laps.reduce((s, l) => s + l.durationMs, 0);
    mount(
      root,
      screen(
        'Session ended',
        el('div', { class: 'page' }, [
          el('h2', { style: { fontSize: '24px', color: 'var(--text)', textTransform: 'none', letterSpacing: 0, marginBottom: '24px' } }, session.name),
          el('div', { class: 'grid-2' }, [
            stat('Laps', String(laps.length)),
            stat('Best', best ? formatLapTime(best.durationMs) : '–'),
            stat('Total', formatLapTime(total))
          ]),
          el('div', { class: 'row', style: { marginTop: '24px' } }, [
            el('a', { class: 'btn surface', href: '#/' }, 'Home'),
            el('a', { class: 'btn primary flex1', href: `#/history/${session.id}` }, 'View details')
          ])
        ])
      )
    );
  })();
}

function buildDetectorConfig(session) {
  if (session.detectionMethod === 'color' && session.calibration.colorTarget) {
    return {
      method: 'color',
      calibration: session.calibration,
      tolerance: { h: 18, s: 40, v: 50 },
      minBlobArea: 50
    };
  }
  if (session.detectionMethod === 'motion') {
    return {
      method: 'motion',
      calibration: session.calibration,
      diffThreshold: 30,
      minHotPixels: 200,
      rearmFrames: 3
    };
  }
  return null;
}

function stat(label, value) {
  return el('div', { class: 'stat' }, [
    el('div', { class: 'label' }, label),
    el('div', { class: 'value' }, value)
  ]);
}

function screen(title, body) {
  return el('div', { class: 'screen' }, [
    el('header', { class: 'header' }, [
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } }, [
        el('a', { class: 'btn icon', href: '#/' }, '←'),
        el('h1', {}, title)
      ])
    ]),
    el('div', { class: 'body' }, body)
  ]);
}
