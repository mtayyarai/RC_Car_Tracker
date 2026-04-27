// Color marker detection worker. HSV threshold + flood-fill blob centroid + line-crossing.
import { rgbToHsv, inHsvRange } from '../js/color.js';
import { crossingMatchesDirection } from '../js/geometry.js';

let cfg = null;
let prevCentroid = null;
let lastCrossingTs = 0;
let lastDebugTs = 0;
let frameCount = 0;
let frameWindowStart = 0;

self.addEventListener('message', async (e) => {
  const msg = e.data;
  if (msg.type === 'init' && msg.config?.method === 'color') {
    cfg = msg.config;
    prevCentroid = null;
    lastCrossingTs = 0;
    self.postMessage({ type: 'ready' });
    return;
  }
  if (msg.type === 'reset') {
    prevCentroid = null;
    lastCrossingTs = 0;
    return;
  }
  if (msg.type === 'stop') {
    cfg = null;
    return;
  }
  if (msg.type === 'frame' && cfg) {
    try {
      const data = await readImageData(msg);
      processFrame(data, msg.ts);
    } catch (err) {
      console.warn('color worker frame error', err);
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
  const w = img.width;
  const h = img.height;
  const data = img.data;
  const target = cfg.calibration.colorTarget;
  if (!target) return;

  const mask = new Uint8Array(w * h);
  let maskCount = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const hsv = rgbToHsv(data[i], data[i + 1], data[i + 2]);
      if (inHsvRange(hsv.h, hsv.s, hsv.v, target, cfg.tolerance)) {
        mask[y * w + x] = 1;
        maskCount++;
      }
    }
  }

  let blob = null;
  if (maskCount >= cfg.minBlobArea) {
    blob = largestBlob(mask, w, h, cfg.minBlobArea);
  }

  frameCount++;
  if (ts - frameWindowStart > 500) {
    const fps = (frameCount * 1000) / (ts - frameWindowStart || 1);
    if (ts - lastDebugTs > 500) {
      self.postMessage({ type: 'debug', stats: { fps, lastBlobArea: blob?.area } });
      lastDebugTs = ts;
    }
    frameWindowStart = ts;
    frameCount = 0;
  }

  if (!blob) {
    prevCentroid = null;
    return;
  }

  const p1 = { x: blob.cx / w, y: blob.cy / h };
  if (prevCentroid) {
    const a = cfg.calibration.lineA;
    const b = cfg.calibration.lineB;
    const dir = cfg.calibration.directionSign ?? 1;
    if (crossingMatchesDirection(prevCentroid, p1, a, b, dir)) {
      if (ts - lastCrossingTs >= 100) {
        const travel = Math.hypot(p1.x - prevCentroid.x, p1.y - prevCentroid.y);
        const confidence = Math.min(1, blob.area / 500) * 0.5 + Math.min(1, travel * 20) * 0.5;
        self.postMessage({ type: 'crossing', ts, confidence });
        lastCrossingTs = ts;
      }
    }
  }
  prevCentroid = p1;
}

function largestBlob(mask, w, h, minArea) {
  const stack = [];
  let best = null;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (mask[idx] !== 1) continue;
      let area = 0;
      let sumX = 0;
      let sumY = 0;
      stack.push(idx);
      mask[idx] = 2;
      while (stack.length) {
        const j = stack.pop();
        const jy = (j / w) | 0;
        const jx = j - jy * w;
        area++;
        sumX += jx;
        sumY += jy;
        if (jx + 1 < w && mask[j + 1] === 1) { mask[j + 1] = 2; stack.push(j + 1); }
        if (jx > 0 && mask[j - 1] === 1) { mask[j - 1] = 2; stack.push(j - 1); }
        if (jy + 1 < h && mask[j + w] === 1) { mask[j + w] = 2; stack.push(j + w); }
        if (jy > 0 && mask[j - w] === 1) { mask[j - w] = 2; stack.push(j - w); }
      }
      if (area >= minArea && (!best || area > best.area)) {
        best = { area, cx: sumX / area, cy: sumY / area };
      }
    }
  }
  return best;
}
