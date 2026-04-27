// Main-thread detection driver. Owns the worker, pumps frames, exposes events.

const SUPPORTS_BITMAP = typeof window !== 'undefined' && typeof window.createImageBitmap === 'function';

export function startDetection({ video, config, onCrossing, onDebug, onReady }) {
  const url = config.method === 'color'
    ? new URL('../workers/colorDetect.worker.js', import.meta.url)
    : new URL('../workers/motionDetect.worker.js', import.meta.url);
  const worker = new Worker(url, { type: 'module' });
  let stopped = false;
  let inflight = false;
  let rafId = 0;
  let canvas = null;

  worker.addEventListener('message', (e) => {
    const m = e.data;
    if (m.type === 'ready') onReady?.();
    else if (m.type === 'crossing') onCrossing?.({ ts: m.ts, confidence: m.confidence });
    else if (m.type === 'debug') onDebug?.(m.stats);
  });

  worker.postMessage({ type: 'init', config });

  const pump = async () => {
    if (stopped) return;
    if (!inflight && video.readyState >= 2 && !video.paused) {
      inflight = true;
      try {
        const ts = performance.now();
        if (SUPPORTS_BITMAP) {
          const bmp = await createImageBitmap(video);
          worker.postMessage({ type: 'frame', bitmap: bmp, ts }, [bmp]);
        } else {
          const w = video.videoWidth;
          const h = video.videoHeight;
          if (w > 0 && h > 0) {
            if (!canvas) canvas = document.createElement('canvas');
            if (canvas.width !== w || canvas.height !== h) {
              canvas.width = w;
              canvas.height = h;
            }
            const c = canvas.getContext('2d', { willReadFrequently: true });
            if (c) {
              c.drawImage(video, 0, 0);
              const imageData = c.getImageData(0, 0, w, h);
              worker.postMessage({ type: 'frame', imageData, ts });
            }
          }
        }
      } catch (err) {
        console.warn('frame transfer failed', err);
      } finally {
        inflight = false;
      }
    }
    rafId = requestAnimationFrame(pump);
  };
  rafId = requestAnimationFrame(pump);

  return {
    reset() { worker.postMessage({ type: 'reset' }); },
    stop() {
      stopped = true;
      cancelAnimationFrame(rafId);
      worker.postMessage({ type: 'stop' });
      worker.terminate();
    }
  };
}
