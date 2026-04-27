// Motion zone detection worker. Rolling background + diff threshold + rising edge.

let cfg = null;
let bg = null;
let bgW = 0;
let bgH = 0;
let belowThresholdFrames = 0;
let lastCrossingTs = 0;
let lastDebugTs = 0;
let frameCount = 0;
let frameWindowStart = 0;

self.addEventListener('message', async (e) => {
  const msg = e.data;
  if (msg.type === 'init' && msg.config?.method === 'motion') {
    cfg = msg.config;
    bg = null;
    belowThresholdFrames = cfg.rearmFrames ?? 3;
    lastCrossingTs = 0;
    self.postMessage({ type: 'ready' });
    return;
  }
  if (msg.type === 'reset') {
    bg = null;
    belowThresholdFrames = cfg?.rearmFrames ?? 3;
    lastCrossingTs = 0;
    return;
  }
  if (msg.type === 'stop') {
    cfg = null;
    bg = null;
    return;
  }
  if (msg.type === 'frame' && cfg) {
    try {
      const data = await readImageData(msg);
      processFrame(data, msg.ts);
    } catch (err) {
      console.warn('motion worker frame error', err);
    } finally {
      msg.bitmap?.close?.();
    }
  }
});

async function readImageData(msg) {
  if (msg.imageData) return msg.imageData;
  const bitmap = msg.bitmap;
  const off = new OffscreenCanvas(bitmap.width, bitmap.height);
  const c = off.getContext('2d');
  c.drawImage(bitmap, 0, 0);
  return c.getImageData(0, 0, bitmap.width, bitmap.height);
}

function processFrame(img, ts) {
  const roi = cfg.calibration.motionRoi ?? { x: 0, y: 0, w: 1, h: 1 };
  const W = img.width;
  const H = img.height;
  const x0 = Math.max(0, Math.floor(roi.x * W));
  const y0 = Math.max(0, Math.floor(roi.y * H));
  const x1 = Math.min(W, Math.ceil((roi.x + roi.w) * W));
  const y1 = Math.min(H, Math.ceil((roi.y + roi.h) * H));
  const w = Math.max(1, x1 - x0);
  const h = Math.max(1, y1 - y0);

  if (!bg || bgW !== w || bgH !== h) {
    bg = new Float32Array(w * h);
    bgW = w;
    bgH = h;
    seedBackground(img, x0, y0, w, h);
    return;
  }

  const data = img.data;
  const alpha = 0.02;
  let hot = 0;
  for (let yy = 0; yy < h; yy++) {
    for (let xx = 0; xx < w; xx++) {
      const i = ((y0 + yy) * W + (x0 + xx)) * 4;
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const idx = yy * w + xx;
      const diff = Math.abs(luma - bg[idx]);
      if (diff > cfg.diffThreshold) hot++;
    }
  }

  frameCount++;
  if (ts - frameWindowStart > 500) {
    const fps = (frameCount * 1000) / (ts - frameWindowStart || 1);
    if (ts - lastDebugTs > 500) {
      self.postMessage({ type: 'debug', stats: { fps, lastHotPixels: hot } });
      lastDebugTs = ts;
    }
    frameWindowStart = ts;
    frameCount = 0;
  }

  const triggered = hot > cfg.minHotPixels;

  if (triggered && belowThresholdFrames >= cfg.rearmFrames) {
    if (ts - lastCrossingTs >= 100) {
      const confidence = Math.min(1, hot / (cfg.minHotPixels * 4));
      self.postMessage({ type: 'crossing', ts, confidence });
      lastCrossingTs = ts;
    }
    belowThresholdFrames = 0;
  } else if (!triggered) {
    belowThresholdFrames++;
    for (let yy = 0; yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) {
        const i = ((y0 + yy) * W + (x0 + xx)) * 4;
        const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const idx = yy * w + xx;
        bg[idx] = bg[idx] * (1 - alpha) + luma * alpha;
      }
    }
  }
}

function seedBackground(img, x0, y0, w, h) {
  const W = img.width;
  const data = img.data;
  for (let yy = 0; yy < h; yy++) {
    for (let xx = 0; xx < w; xx++) {
      const i = ((y0 + yy) * W + (x0 + xx)) * 4;
      bg[yy * w + xx] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
  }
}
