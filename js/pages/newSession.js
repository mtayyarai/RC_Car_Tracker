import { db } from '../db.js';
import { DEFAULT_SETTINGS } from '../state.js';
import { startCamera } from '../camera.js';
import { startDetection } from '../detection.js';
import { sampleHsvFromVideo } from '../sampling.js';
import { el, mount } from '../dom.js';

const DEFAULT_LINE = { lineA: { x: 0.2, y: 0.5 }, lineB: { x: 0.8, y: 0.5 } };
const DEFAULT_ROI = { x: 0.2, y: 0.4, w: 0.6, h: 0.2 };

export async function renderNewSession({ mount: root }) {
  const profile = await db.firstProfile();
  const stored = (await db.getSettings()) ?? {};
  const settings = { ...DEFAULT_SETTINGS, ...stored };

  // Wizard state ----------------------------------------------------------------
  const state = {
    step: 'camera', // camera | method | roi | sample | calibrate | options
    method: 'color',
    calib: { ...DEFAULT_LINE, directionSign: 1 },
    sessionName: '',
    trackName: '',
    minLapTimeMs: settings.defaultMinLapTimeMs,
    maxLaps: settings.defaultMaxLaps,
    cameraInfo: null,
    cameraError: null,
    detectionFps: 0,
    detectionReady: false,
    calibCountdown: null,
    calibPassed: false,
    calibError: null
  };

  // DOM scaffold ----------------------------------------------------------------
  const video = el('video', { autoplay: true, playsinline: true, muted: true });
  const overlayCanvas = el('canvas', { class: 'overlay-canvas' });
  const topBarTitle = el('h1', {}, 'New Session');
  const resBadge = el('div', { class: 'badge' }, '—');
  const stepDots = el('div', { class: 'step-indicator' });
  const pill = el('div', { class: 'pill', style: { display: 'none' } });
  const debugBadge = el('div', { class: 'debug-badge' }, '—');
  const sheetInner = el('div', { class: 'inner' });
  const errorOverlay = el('div', {
    style: {
      position: 'absolute', inset: 0, display: 'none', alignItems: 'center',
      justifyContent: 'center', background: 'rgba(0,0,0,0.8)', textAlign: 'center', padding: '24px',
      color: 'var(--danger)', zIndex: 25
    }
  });

  const view = el('div', { class: 'fullscreen' }, [
    video,
    overlayCanvas,
    errorOverlay,
    el('div', { class: 'top-bar' }, [
      el('div', { class: 'row' }, [
        el('a', { class: 'btn icon', href: '#/' }, '←'),
        topBarTitle,
        resBadge
      ]),
      stepDots
    ]),
    pill,
    el('div', { class: 'bottom-sheet' }, sheetInner),
    debugBadge
  ]);

  mount(root, view);

  // Start camera ----------------------------------------------------------------
  let camera = null;
  try {
    camera = await startCamera({ facing: 'environment' });
    state.cameraInfo = camera;
    video.srcObject = camera.stream;
    resBadge.textContent = camera.width ? `${camera.width}×${camera.height}` : '—';
  } catch (err) {
    state.cameraError = err.message ?? 'Camera failed';
    errorOverlay.style.display = 'flex';
    errorOverlay.textContent = state.cameraError;
  }

  // Detection (wired during calibrate step) -------------------------------------
  let detection = null;
  function startCalibrationDetector() {
    stopDetector();
    if (!camera) return;
    const config = buildDetectorConfig(state);
    if (!config) return;
    detection = startDetection({
      video,
      config,
      onReady: () => {
        state.detectionReady = true;
        renderUI();
      },
      onCrossing: () => {
        if (state.calibCountdown == null) return;
        state.calibPassed = true;
        state.calibCountdown = null;
        state.calibError = null;
        renderUI();
      },
      onDebug: (s) => {
        state.detectionFps = Math.round(s.fps);
        debugBadge.textContent = `cam ${camera.fps}fps · proc ${state.detectionFps}fps`;
      }
    });
  }
  function stopDetector() {
    if (detection) detection.stop();
    detection = null;
    state.detectionReady = false;
  }

  // Drawing -------------------------------------------------------------------
  function repaintOverlay() {
    const r = overlayCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    overlayCanvas.width = Math.round(r.width * dpr);
    overlayCanvas.height = Math.round(r.height * dpr);
    const c = overlayCanvas.getContext('2d');
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, r.width, r.height);

    if (state.step !== 'roi' && state.step !== 'calibrate' && state.step !== 'sample') return;
    const w = r.width;
    const h = r.height;

    if (state.step === 'sample' && state.method === 'color' && state.calib.colorTarget) {
      c.fillStyle = `hsl(${state.calib.colorTarget.h}, 100%, 50%)`;
      c.fillRect(w - 64, 90, 52, 52);
      c.strokeStyle = '#fff';
      c.lineWidth = 2;
      c.strokeRect(w - 64, 90, 52, 52);
      return;
    }

    if (state.method === 'color') {
      c.lineWidth = 4;
      c.strokeStyle = '#f59e0b';
      c.shadowColor = 'rgba(0,0,0,0.6)';
      c.shadowBlur = 6;
      c.beginPath();
      c.moveTo(state.calib.lineA.x * w, state.calib.lineA.y * h);
      c.lineTo(state.calib.lineB.x * w, state.calib.lineB.y * h);
      c.stroke();
      c.shadowBlur = 0;
      for (const p of [state.calib.lineA, state.calib.lineB]) {
        c.fillStyle = '#f59e0b';
        c.beginPath();
        c.arc(p.x * w, p.y * h, 14, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#000';
        c.lineWidth = 2;
        c.stroke();
      }
      const mx = ((state.calib.lineA.x + state.calib.lineB.x) / 2) * w;
      const my = ((state.calib.lineA.y + state.calib.lineB.y) / 2) * h;
      const dx = state.calib.lineB.x - state.calib.lineA.x;
      const dy = state.calib.lineB.y - state.calib.lineA.y;
      const sign = state.calib.directionSign ?? 1;
      const nx = -dy * sign;
      const ny = dx * sign;
      const len = Math.hypot(nx, ny) || 1;
      const ax = (nx / len) * 36;
      const ay = (ny / len) * 36;
      c.strokeStyle = '#10b981';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(mx, my);
      c.lineTo(mx + ax, my + ay);
      c.stroke();
    } else if (state.method === 'motion') {
      const roi = state.calib.motionRoi ?? DEFAULT_ROI;
      c.strokeStyle = '#f59e0b';
      c.lineWidth = 4;
      c.shadowColor = 'rgba(0,0,0,0.6)';
      c.shadowBlur = 6;
      c.strokeRect(roi.x * w, roi.y * h, roi.w * w, roi.h * h);
      c.shadowBlur = 0;
      c.fillStyle = 'rgba(245,158,11,0.15)';
      c.fillRect(roi.x * w, roi.y * h, roi.w * w, roi.h * h);
    }
  }

  const ro = new ResizeObserver(repaintOverlay);
  ro.observe(overlayCanvas);

  // Pointer handling ---------------------------------------------------------
  let drag = null;
  let dragStart = null;
  function localCoords(e) {
    const r = overlayCanvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    return { x, y, norm: { x: x / r.width, y: y / r.height } };
  }
  overlayCanvas.addEventListener('pointerdown', (e) => {
    overlayCanvas.setPointerCapture(e.pointerId);
    const p = localCoords(e);
    if (state.step === 'sample' && state.method === 'color') {
      const target = sampleHsvFromVideo(video, p.norm);
      state.calib = { ...state.calib, colorTarget: target };
      repaintOverlay();
      renderUI();
      return;
    }
    if (state.step !== 'roi') return;
    if (state.method === 'color') {
      const da = Math.hypot(p.norm.x - state.calib.lineA.x, p.norm.y - state.calib.lineA.y);
      const db = Math.hypot(p.norm.x - state.calib.lineB.x, p.norm.y - state.calib.lineB.y);
      drag = da < db ? 'A' : 'B';
      const which = drag;
      state.calib = { ...state.calib, [which === 'A' ? 'lineA' : 'lineB']: p.norm };
      repaintOverlay();
    } else if (state.method === 'motion') {
      drag = 'roi';
      dragStart = p.norm;
      state.calib = { ...state.calib, motionRoi: { x: p.norm.x, y: p.norm.y, w: 0.001, h: 0.001 } };
      repaintOverlay();
    }
  });
  overlayCanvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = localCoords(e);
    if (drag === 'A' || drag === 'B') {
      state.calib = { ...state.calib, [drag === 'A' ? 'lineA' : 'lineB']: p.norm };
    } else if (drag === 'roi' && dragStart) {
      const x = Math.min(dragStart.x, p.norm.x);
      const y = Math.min(dragStart.y, p.norm.y);
      const w = Math.abs(p.norm.x - dragStart.x);
      const h = Math.abs(p.norm.y - dragStart.y);
      state.calib = { ...state.calib, motionRoi: { x, y, w, h } };
    }
    repaintOverlay();
  });
  overlayCanvas.addEventListener('pointerup', () => {
    drag = null;
    dragStart = null;
    renderUI();
  });

  // Step navigation ----------------------------------------------------------
  function nextStep(s, m) {
    if (s === 'camera') return 'method';
    if (s === 'method') return 'roi';
    if (s === 'roi') return m === 'color' ? 'sample' : 'calibrate';
    if (s === 'sample') return 'calibrate';
    if (s === 'calibrate') return 'options';
    return 'options';
  }
  function prevStep(s, m) {
    if (s === 'options') return 'calibrate';
    if (s === 'calibrate') return m === 'color' ? 'sample' : 'roi';
    if (s === 'sample') return 'roi';
    if (s === 'roi') return 'method';
    if (s === 'method') return 'camera';
    return 'camera';
  }

  function canGoNext() {
    if (state.step === 'camera') return !!camera && !state.cameraError;
    if (state.step === 'method') return true;
    if (state.step === 'roi') {
      if (state.method === 'color') {
        return Math.hypot(state.calib.lineA.x - state.calib.lineB.x, state.calib.lineA.y - state.calib.lineB.y) > 0.05;
      }
      const r = state.calib.motionRoi;
      return !!r && r.w > 0.05 && r.h > 0.05;
    }
    if (state.step === 'sample') return state.method === 'motion' || !!state.calib.colorTarget;
    if (state.step === 'calibrate') return state.calibPassed;
    return state.minLapTimeMs >= 500 && state.maxLaps > 0;
  }

  function setStep(next) {
    state.step = next;
    if (next === 'calibrate') {
      state.calibPassed = false;
      state.calibError = null;
      state.calibCountdown = null;
      startCalibrationDetector();
    } else {
      stopDetector();
    }
    renderUI();
    repaintOverlay();
  }

  function startCalibrationCountdown() {
    state.calibPassed = false;
    state.calibError = null;
    state.calibCountdown = 3;
    renderUI();
    const tick = () => {
      if (state.step !== 'calibrate') return;
      if (state.calibCountdown == null) return;
      if (state.calibCountdown > 0) {
        state.calibCountdown -= 1;
        renderUI();
        setTimeout(tick, 1000);
      } else {
        // Window: 30 s for crossing
        const t = setTimeout(() => {
          if (!state.calibPassed && state.step === 'calibrate') {
            state.calibError = 'No crossing in 30 s. Adjust marker, ROI, or lighting and retry.';
            state.calibCountdown = null;
            renderUI();
          }
        }, 30000);
        // Stash so cleanup can clear it
        cleanupTimers.push(t);
      }
    };
    setTimeout(tick, 1000);
  }
  const cleanupTimers = [];

  // Save and start ----------------------------------------------------------
  async function startSession() {
    if (!profile) return;
    const id = await db.add('sessions', {
      profileId: profile.id,
      name: state.sessionName.trim() || `Session ${new Date().toLocaleString()}`,
      trackName: state.trackName.trim() || undefined,
      detectionMethod: state.method,
      calibration: buildCalibration(state),
      minLapTimeMs: state.minLapTimeMs,
      startedAt: Date.now()
    });
    location.hash = `/session/${id}?maxLaps=${state.maxLaps}`;
  }

  // ---- Renderer for sheet + dots + pill ----------------------------------
  function renderUI() {
    // Step dots
    const labels = state.method === 'motion'
      ? ['camera', 'method', 'roi', 'calibrate', 'options']
      : ['camera', 'method', 'roi', 'sample', 'calibrate', 'options'];
    stepDots.replaceChildren(
      ...labels.flatMap((l, i) => {
        const d = el('span', { class: `dot ${l === state.step ? 'active' : ''}` }, String(i + 1));
        const node = i < labels.length - 1 ? [d, el('span', { class: 'sep' }, '›')] : [d];
        return node;
      })
    );

    // Calibration pill
    if (state.step === 'calibrate') {
      pill.style.display = '';
      pill.textContent =
        state.calibCountdown != null && state.calibCountdown > 0
          ? `Drive across in ${state.calibCountdown}…`
          : state.calibPassed
            ? 'Detected ✓'
            : state.calibError
              ? state.calibError
              : state.detectionReady
                ? 'Ready — tap Start test'
                : 'Initializing detector…';
    } else {
      pill.style.display = 'none';
    }

    // Bottom sheet
    sheetInner.replaceChildren(stepBody(), buttonRow());
  }

  function stepBody() {
    if (state.step === 'camera') {
      const text = camera
        ? `Camera ready: ${camera.width}×${camera.height}${camera.fps ? ` @ ${camera.fps}fps` : ''}. Tap Next.`
        : 'Allow camera access to continue.';
      return el('p', { style: { fontSize: '14px', color: 'var(--muted)', margin: 0 } }, text);
    }
    if (state.step === 'method') {
      return el('div', { class: 'method-grid' }, [
        methodCard('color', 'Color marker', 'Bright marker on the car. More accurate.'),
        methodCard('motion', 'Motion zone', 'No marker — motion through a strip.')
      ]);
    }
    if (state.step === 'roi') {
      const items = [
        el(
          'p',
          { style: { fontSize: '14px', color: 'var(--muted)', margin: 0 } },
          state.method === 'color'
            ? 'Drag the orange dots to draw the finish line.'
            : 'Drag a rectangle over the finish strip.'
        )
      ];
      if (state.method === 'color') {
        items.push(
          el(
            'button',
            {
              class: 'btn surface',
              onClick: () => {
                state.calib = { ...state.calib, directionSign: state.calib.directionSign === -1 ? 1 : -1 };
                repaintOverlay();
              }
            },
            'Flip direction (green arrow)'
          )
        );
      }
      return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, items);
    }
    if (state.step === 'sample') {
      const t = state.calib.colorTarget;
      return el(
        'p',
        { style: { fontSize: '14px', color: 'var(--muted)', margin: 0 } },
        `Tap the marker on the car in the live view to sample its color.${
          t ? ` HSV: ${Math.round(t.h)}°, ${Math.round(t.s)}, ${Math.round(t.v)}` : ''
        }`
      );
    }
    if (state.step === 'calibrate') {
      return el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, [
        el(
          'button',
          {
            class: 'btn primary',
            disabled: !state.detectionReady || state.calibCountdown !== null,
            onClick: startCalibrationCountdown
          },
          state.calibPassed ? 'Re-test' : 'Start test'
        ),
        state.calibPassed ? el('span', { class: 'text-success', style: { fontSize: '14px' } }, 'Ready to race.') : null
      ]);
    }
    // options
    const sessionInput = el('input', {
      class: 'input',
      placeholder: 'Session name (optional)',
      value: state.sessionName
    });
    sessionInput.addEventListener('input', () => (state.sessionName = sessionInput.value));
    const trackInput = el('input', {
      class: 'input',
      placeholder: 'Track (optional)',
      value: state.trackName
    });
    trackInput.addEventListener('input', () => (state.trackName = trackInput.value));
    const minInput = el('input', {
      class: 'input',
      type: 'number',
      min: 500,
      max: 60000,
      step: 100,
      value: state.minLapTimeMs
    });
    minInput.addEventListener('input', () => (state.minLapTimeMs = Number(minInput.value)));
    const maxInput = el('input', {
      class: 'input',
      type: 'number',
      min: 1,
      max: 500,
      value: state.maxLaps
    });
    maxInput.addEventListener('input', () => (state.maxLaps = Number(maxInput.value)));

    return el('div', { style: { display: 'grid', gap: '8px' } }, [
      sessionInput,
      trackInput,
      el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' } }, [
        el('label', { class: 'field' }, [
          el('span', { class: 'label' }, 'Min lap (ms)'),
          minInput
        ]),
        el('label', { class: 'field' }, [
          el('span', { class: 'label' }, 'Max laps'),
          maxInput
        ])
      ])
    ]);
  }

  function methodCard(method, title, desc) {
    return el(
      'button',
      {
        class: `method-card ${state.method === method ? 'active' : ''}`,
        onClick: () => {
          state.method = method;
          renderUI();
          repaintOverlay();
        }
      },
      [el('div', { class: 'title' }, title), el('div', { class: 'desc' }, desc)]
    );
  }

  function buttonRow() {
    const back = el(
      'button',
      {
        class: 'btn surface',
        disabled: state.step === 'camera',
        onClick: () => setStep(prevStep(state.step, state.method))
      },
      'Back'
    );
    const isLast = state.step === 'options';
    const next = el(
      'button',
      {
        class: 'btn primary flex1',
        disabled: !canGoNext(),
        onClick: () => {
          if (isLast) startSession();
          else setStep(nextStep(state.step, state.method));
        }
      },
      isLast ? 'Start session' : 'Next'
    );
    return el('div', { style: { display: 'flex', gap: '8px' } }, [back, next]);
  }

  // First paint
  video.addEventListener('loadedmetadata', repaintOverlay, { once: true });
  renderUI();
  repaintOverlay();

  return () => {
    cleanupTimers.forEach(clearTimeout);
    ro.disconnect();
    stopDetector();
    if (camera) camera.stop();
  };
}

function buildDetectorConfig(state) {
  if (state.method === 'color' && state.calib.colorTarget) {
    return {
      method: 'color',
      calibration: buildCalibration(state),
      tolerance: { h: 18, s: 40, v: 50 },
      minBlobArea: 50
    };
  }
  if (state.method === 'motion') {
    return {
      method: 'motion',
      calibration: buildCalibration(state),
      diffThreshold: 30,
      minHotPixels: 200,
      rearmFrames: 3
    };
  }
  return null;
}

function buildCalibration(state) {
  return {
    lineA: state.calib.lineA,
    lineB: state.calib.lineB,
    colorTarget: state.method === 'color' ? state.calib.colorTarget : undefined,
    motionRoi: state.method === 'motion' ? state.calib.motionRoi ?? DEFAULT_ROI : undefined,
    directionSign: state.calib.directionSign ?? 1
  };
}
